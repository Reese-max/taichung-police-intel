import LocalConditionsPanel from "../../components/LocalConditionsPanel.js";
import NationalWatchesPanel from "../../components/NationalWatchesPanel.js";
import "./tracking.css";

export const metadata = { title: "我的追蹤｜警察工作知識查詢" };

export default function TrackingPage() {
  return <>
    <NationalWatchesPanel />
    <LocalConditionsPanel />
  </>;
}
