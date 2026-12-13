import "./globals.css";
import "./v2.css";
import "./govintel.css";

import GovIntelFrame from "../components/GovIntelFrame.js";


export const metadata = {
  title: "警察工作知識查詢－議會質詢、立法院、政府採購與警政統計官方資料",
  description: "給警察同仁的官方公開資料查詢：議會質詢與答復、立法院議案、政府採購、警政統計通報、警政署新聞稿、打詐執行成效與開放資料集，每筆結果附官方原文連結，官方未提供日期者會註明。",
};

export const viewport = {
  themeColor: "#0f1923",
};

export default function RootLayout({ children }) {
  return (
    <html lang="zh-Hant-TW">
      <body>
        <GovIntelFrame>{children}</GovIntelFrame>
      </body>
    </html>
  );
}
