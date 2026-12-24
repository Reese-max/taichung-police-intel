"""The search form every Kaohsiung municipal-question entry page carries."""

FORM = """<form method="post" action="./default.aspx" id="form1">
<input type="hidden" name="__VIEWSTATE" value="state" />
<input type="hidden" name="__EVENTVALIDATION" value="valid" />
<select name="ctl00$ContentPlaceHolder1$uscPeriodSessionMeeting$ddlSession">
<option value="0704">第4屆</option><option selected="selected" value="0705">第5屆</option>
</select></form>"""
