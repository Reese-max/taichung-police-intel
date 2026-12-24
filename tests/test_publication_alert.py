import copy
from datetime import datetime, timezone
import importlib.util
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest import mock

spec = importlib.util.spec_from_file_location('publication_alert', Path(__file__).resolve().parents[1] / 'scripts/publication-alert.py')
alert = importlib.util.module_from_spec(spec)
spec.loader.exec_module(alert)

spec = importlib.util.spec_from_file_location('publication_outcome', Path(__file__).resolve().parents[1] / 'scripts/publication-outcome.py')
outcome = importlib.util.module_from_spec(spec)
spec.loader.exec_module(outcome)


class FakeGithub:
    def __init__(self):
        self.issues = {}
        self.comments = {}
        self.writes = []
        self.corrupt_readback = False
        self.fail_close = False
        self.drop_assignees = False

    def __call__(self, path, payload=None, method=None):
        bot = {'login': 'github-actions[bot]'}
        if payload is not None:
            self.writes.append((method or 'POST', path))
        if path == 'issues' and payload is not None:
            number = 1000 + len(self.issues)
            self.issues[number] = {'number': number, 'state': 'open', 'user': bot, 'title': payload['title'],
                'body': payload['body'], 'labels': payload['labels'],
                'assignees': [{'login': name} for name in payload['assignees']]}
            return copy.deepcopy(self.issues[number])
        if path.startswith('issues?'):
            return copy.deepcopy([row for row in self.issues.values() if row['state'] == 'open'])
        if path.startswith('issues/comments/'):
            return copy.deepcopy(self.comments[int(path.rsplit('/', 1)[1])])
        number = int(path.split('/')[1].split('?')[0])
        if '/comments' in path:
            if payload is None:
                return copy.deepcopy([row for row in self.comments.values() if row['issue'] == number])
            identifier = len(self.comments) + 1
            self.comments[identifier] = {'id': identifier, 'issue': number, 'body': payload['body'], 'user': bot}
            return copy.deepcopy(self.comments[identifier])
        if method == 'PATCH':
            if self.fail_close and payload.get('state') == 'closed':
                raise OSError('close failed')
            self.issues[number].update(payload)
            if 'assignees' in payload:
                self.issues[number]['assignees'] = [{'login': name} for name in payload['assignees']]
        if self.drop_assignees:  # GitHub silently ignores assignees it does not accept
            self.issues[number]['assignees'] = []
        row = copy.deepcopy(self.issues[number])
        if self.corrupt_readback:
            row['body'] += 'changed'
        return row

    @property
    def body(self):
        return list(self.issues.values())[-1]['body']


class PublicationAlertTests(unittest.TestCase):
    def setUp(self):
        self.env = mock.patch.dict(os.environ, {'GITHUB_REPOSITORY': alert.REPOSITORY,
            'GITHUB_ACTIONS': 'true', 'GITHUB_RUN_ID': '123', 'GITHUB_RUN_ATTEMPT': '1'})
        self.env.start()
        self.addCleanup(self.env.stop)
        self.github = FakeGithub()
        self.health = {'kind': 'GOVINTEL_RUNTIME_HEALTH_RECEIPT', 'run_id': '123', 'run_attempt': '1',
            'observed_at': datetime.now(timezone.utc).isoformat(),
            'phase_results': {key: 'success' for key in alert.PHASES},
            'job_results': {'BUILD_RESULT': 'success', 'DEPLOY_RESULT': 'success'},
            'public_data_verified': True, 'query_deployment_verified': True,
            'production_verified': False, 'query_readiness': 'RIGHTS_BLOCKED'}

    def send(self, health=None, scope='PRODUCTION_PUBLICATION', drift=None):
        return alert.deliver(health or self.health, scope=scope, drift=drift, request=self.github)

    def send_run(self, run_id, **kwargs):
        self.health['run_id'] = run_id
        with mock.patch.dict(os.environ, {'GITHUB_RUN_ID': run_id}):
            return self.send(**kwargs)

    def test_first_failure_opens_one_assigned_issue_and_retry_reuses_it(self):
        self.health['phase_results']['PRESERVE'] = 'failure'
        self.health['raw_query'] = 'PRIVATE_QUERY_MUST_NOT_LEAVE'
        self.health['access_token'] = 'PRIVATE_TOKEN_MUST_NOT_LEAVE'
        first = self.send()
        second = self.send()
        self.assertEqual(first['status'], 'DELIVERED_READBACK_VERIFIED')
        self.assertEqual(first['failed_phases'], ['PRESERVE'])
        self.assertEqual((first['action'], second['action']), ('CREATED', 'UPDATED'))
        self.assertEqual(first['issue'], second['issue'])
        self.assertTrue(first['assigned'])
        self.assertEqual(self.github.issues[first['issue']]['assignees'], [{'login': 'Reese-max'}])
        self.assertEqual(self.github.issues[first['issue']]['labels'], ['publication-alert'])
        self.assertEqual((len(self.github.issues), len(self.github.comments)), (1, 0))
        self.assertIsNone(first['human_acknowledged'])
        body = self.github.body
        self.assertNotIn('PRIVATE_QUERY_MUST_NOT_LEAVE', body)
        self.assertNotIn('PRIVATE_TOKEN_MUST_NOT_LEAVE', body)

    def publication_health(self, **overrides):
        return outcome.runtime_health({
            **self.health['phase_results'], **self.health['job_results'],
            'GITHUB_RUN_ID': '123', 'GITHUB_RUN_ATTEMPT': '1',
            'STATE_COMMIT': 'a' * 40, 'GENERATION_ID': 'b' * 64,
            'EVIDENCE_URL': f'https://github.com/{alert.REPOSITORY}/actions/runs/123/artifacts/456',
            **overrides,
        })

    def test_failure_alert_locates_retained_evidence_and_exact_checkpoint(self):
        for phase in ('PRESERVE', 'PAGES_UPLOAD', 'PAGES_DEPLOY', 'PUBLIC_VERIFY'):
            with self.subTest(phase=phase):
                self.github = FakeGithub()
                health = self.publication_health(**{phase: 'failure'})
                receipt = self.send(health)
                body = self.github.body
                self.assertEqual(receipt['failed_phases'], [phase])
                self.assertEqual(health.get('evidence_url'),
                    f'https://github.com/{alert.REPOSITORY}/actions/runs/123/artifacts/456')
                self.assertIn(health['evidence_url'], body)
                self.assertIn(health['state_commit'], body)
                self.assertIn(health['generation_id'], body)
                self.assertEqual(self.send(health)['issue'], receipt['issue'])
                self.assertEqual(len(self.github.issues), 1)

    def test_failed_evidence_upload_keeps_checkpoint_without_a_download_link(self):
        health = self.publication_health(PRESERVE='failure', EVIDENCE='failure')
        self.assertIsNone(health.get('evidence_url'))
        self.send(health)
        body = self.github.body
        self.assertNotIn('/artifacts/', body)
        self.assertIn(health['state_commit'], body)
        self.assertIn('未取得成功上傳的 evidence artifact 連結', body)

    def test_untrusted_evidence_locations_never_reach_public_alerts(self):
        prefix = f'https://github.com/{alert.REPOSITORY}/actions/runs/123/artifacts/456'
        for url in (prefix + '?token=PRIVATE', prefix + '#PRIVATE',
                    prefix.replace('github.com/', 'PRIVATE@github.com/'),
                    prefix.replace(alert.REPOSITORY, 'foreign/repository'),
                    prefix.replace('/runs/123/', '/runs/999/'),
                    prefix + '> PRIVATE', 'https://evil.test/PRIVATE'):
            with self.subTest(url=url):
                self.github = FakeGithub()
                health = self.publication_health(PRESERVE='failure', EVIDENCE_URL=url)
                self.assertIsNone(health.get('evidence_url'))
                # The alert also validates receipt fields at its own trust boundary.
                health.update(evidence_url=url, state_commit='PRIVATE_STATE', generation_id='PRIVATE_GENERATION')
                self.send(health)
                body = self.github.body
                self.assertNotIn('/artifacts/', body)
                self.assertNotIn('PRIVATE', body)

    def test_cancellation_and_contract_block_are_alerted(self):
        self.health['phase_results']['PAGES_DEPLOY'] = 'cancelled'
        self.health['schema_drift_overall'] = 'BLOCKED'
        self.assertEqual(self.send()['failed_phases'], ['PAGES_DEPLOY', 'SCHEMA_DRIFT'])

    def test_readback_corruption_fails_instead_of_claiming_delivery(self):
        self.health['phase_results']['PRESERVE'] = 'failure'
        self.github.corrupt_readback = True
        with self.assertRaisesRegex(ValueError, 'readback mismatch'):
            self.send()

    def test_lost_assignment_is_restored_and_never_reported_as_delivered(self):
        self.health['phase_results']['PRESERVE'] = 'failure'
        issue = self.github.issues[self.send()['issue']]
        issue['assignees'] = [{'login': 'someone'}]
        self.assertTrue(self.send()['assigned'])
        self.assertEqual(issue['assignees'], [{'login': 'someone'}, {'login': 'Reese-max'}])
        self.github.drop_assignees = True
        with self.assertRaisesRegex(ValueError, 'not assigned'):
            self.send()
        self.assertEqual((len(self.github.issues), len(self.github.comments)), (1, 0))

    def test_workflow_repository_and_receipt_run_must_match_before_post(self):
        self.health['phase_results']['PRESERVE'] = 'failure'
        for key, value in [('GITHUB_REPOSITORY', 'foreign/repository'), ('GITHUB_RUN_ID', '999'),
                           ('GITHUB_RUN_ATTEMPT', '2'), ('GITHUB_ACTIONS', 'false')]:
            with self.subTest(key=key), mock.patch.dict(os.environ, {key:value}):
                with self.assertRaises(ValueError):
                    self.send()
        self.assertEqual(self.github.writes, [])

    def test_rights_blocked_alone_does_not_create_a_failure_alert(self):
        self.assertEqual(self.send()['status'], 'NO_OPEN_ALERT')
        self.assertEqual(self.github.writes, [])

    def test_production_recovery_requires_exact_public_and_gateway_verification(self):
        self.health['phase_results']['PRESERVE'] = 'failure'
        failed = self.send()
        self.health['phase_results']['PRESERVE'] = 'success'
        self.health['query_deployment_verified'] = False
        self.assertEqual(self.send()['status'], 'NO_INFRASTRUCTURE_RECOVERY_PROOF')
        self.assertEqual(self.github.issues[failed['issue']]['state'], 'open')
        self.health['query_deployment_verified'] = True
        recovery = self.send()
        self.assertEqual((recovery['mode'], recovery['action'], recovery['issue']),
                         ('RECOVERY', 'CLOSED', failed['issue']))
        self.assertEqual(self.github.issues[failed['issue']]['state'], 'closed')
        self.assertIn('已恢復正常', self.github.comments[recovery['comment_id']]['body'])
        self.assertIsNone(recovery['human_acknowledged'])

    def test_drill_and_production_alerts_do_not_close_each_other(self):
        self.health['phase_results']['PAGES_UPLOAD'] = 'failure'
        drill = self.send(scope='ISOLATED_ARTIFACT_UPLOAD_DRILL')
        self.health['phase_results']['PAGES_UPLOAD'] = 'success'
        self.assertEqual(self.send()['status'], 'NO_OPEN_ALERT')
        result = self.send(scope='ISOLATED_ARTIFACT_UPLOAD_DRILL')
        self.assertEqual((result['issue'], result['action']), (drill['issue'], 'CLOSED'))

    def test_recovery_retry_after_a_failed_close_does_not_repeat_the_comment(self):
        self.health['phase_results']['PRESERVE'] = 'failure'
        self.send()
        self.health['phase_results']['PRESERVE'] = 'success'
        self.github.fail_close = True
        with self.assertRaises(OSError):
            self.send()
        self.github.fail_close = False
        self.assertEqual(self.send()['action'], 'CLOSED')
        self.assertEqual(len(self.github.comments), 1)
        self.assertEqual(self.send()['status'], 'NO_OPEN_ALERT')

    def test_ongoing_failure_rewrites_the_body_and_next_outage_opens_a_new_issue(self):
        self.health['phase_results']['PRESERVE'] = 'failure'
        first = self.send_run('123')
        for run_id in ('124', '125', '126'):
            self.assertEqual(self.send_run(run_id)['issue'], first['issue'])
        self.assertEqual((len(self.github.issues), len(self.github.comments)), (1, 0))
        self.assertIn('/actions/runs/126/', self.github.body)
        self.assertNotIn('/actions/runs/123/', self.github.body)
        self.health['phase_results']['PRESERVE'] = 'success'
        self.send_run('127')
        self.assertEqual(len(self.github.comments), 1)
        self.health['phase_results']['PRESERVE'] = 'failure'
        again = self.send_run('128')
        self.assertEqual(again['action'], 'CREATED')
        self.assertNotEqual(again['issue'], first['issue'])

    def test_a_new_failing_phase_during_an_outage_comments_once(self):
        self.health['schema_drift_overall'] = 'BLOCKED'
        first = self.send_run('123')
        self.health['phase_results']['WORKER_DEPLOY'] = 'failure'
        second = self.send_run('124')
        self.assertEqual(second['issue'], first['issue'])
        self.assertEqual(len(self.github.comments), 1)
        comment = self.github.comments[second['comment_id']]['body']
        self.assertIn('WORKER_DEPLOY', comment)
        self.assertNotIn('SCHEMA_DRIFT', comment)
        self.assertIn('/actions/runs/124/', comment)
        self.assertIsNone(self.send_run('125')['comment_id'])
        self.health['phase_results']['WORKER_DEPLOY'] = 'success'
        self.assertIsNone(self.send_run('126')['comment_id'])
        self.assertEqual(len(self.github.comments), 1)

    def test_issues_of_other_authors_are_never_touched(self):
        self.health['phase_results']['PRESERVE'] = 'failure'
        first = self.send()
        self.github.issues[first['issue']]['user'] = {'login': 'someone'}
        self.assertEqual(self.send()['action'], 'CREATED')

    def test_unreachable_sources_are_not_called_format_drift(self):
        self.health['schema_drift_overall'] = 'BLOCKED'
        drift = alert.drift_summary({'sources': [
            {'source_id': 'S-001', 'status': 'NO_DRIFT', 'reasons': ['LIST_WINDOW_NOT_PROVEN']},
            {'source_id': 'S-028', 'status': 'SOURCE_UNAVAILABLE',
             'reasons': ['LIVE_FETCH_READTIMEOUT', 'PRIVATE <script>'],
             'last_known_good': {'observed_at': '2026-12-13T02:08:14+00:00'}},
            {'source_id': 'PRIVATE_id', 'status': 'SOURCE_UNAVAILABLE', 'reasons': []}]})
        issue = self.github.issues[self.send(drift=drift)['issue']]
        self.assertEqual(issue['title'], '發布告警：來源連不上')
        self.assertIn('- `S-028`（LIVE_FETCH_READTIMEOUT、最後正常 2026-12-13）', issue['body'])
        self.assertNotIn('來源格式改變', issue['body'])
        self.assertNotIn('S-001', issue['body'])
        self.assertNotIn('PRIVATE', issue['body'])
        drift = alert.drift_summary({'sources': [{'source_id': 'S-032', 'status': 'BREAKING_DRIFT', 'reasons': []}]})
        self.assertEqual(self.github.issues[self.send(drift=drift)['issue']]['title'], '發布告警：來源格式改變')
        self.assertEqual(self.github.issues[self.send()['issue']]['title'], '發布告警：SCHEMA_DRIFT')

    def test_missing_drift_receipt_still_delivers(self):
        self.health['schema_drift_overall'] = 'BLOCKED'
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'health.json').write_text(json.dumps(self.health), encoding='utf-8')
            argv = ['publication-alert', '--health', str(root / 'health.json'),
                    '--drift-receipt', str(root / 'missing.json'), '--output', str(root / 'out.json')]
            deliver = alert.deliver
            with mock.patch.object(sys, 'argv', argv), mock.patch.object(alert, 'deliver',
                    side_effect=lambda health, **kwargs: deliver(health, request=self.github, **kwargs)):
                self.assertEqual(alert.main(), 0)
            self.assertEqual(json.loads((root / 'out.json').read_text(encoding='utf-8'))['action'], 'CREATED')


if __name__ == '__main__':
    unittest.main()
