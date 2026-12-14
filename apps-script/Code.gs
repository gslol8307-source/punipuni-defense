// NEON DEFENSE ―ネオン要塞― Apps Script側
// 画面はGitHubの最新版を毎回取得するので、コードを更新すればApps Script側も自動で最新になる（再デプロイ不要）
// リアルタイム同期はRenderのWebSocketサーバー
function doGet() {
  var url = 'https://raw.githubusercontent.com/gslol8307-source/punipuni-defense/main/apps-script/index.html';
  var html = UrlFetchApp.fetch(url, { muteHttpExceptions: true }).getContentText();
  return HtmlService.createHtmlOutput(html)
    .setTitle("NEON DEFENSE ―ネオン要塞―")
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}
