// 這個站的操作測試設定（kit.mjs 讀）。程式、樣式、字型都在 dist；圖在 img.casper.tw，測試時不連外，給一張空白的。
// 檔名照真的上傳過的一個一個寫，不從網站的程式讀：程式裡打錯一個字，用到那張圖的測試就會失敗。換圖時這裡一起改
const IMAGES = /^https:\/\/img\.casper\.tw\/brand\/(ghost\/s-(logo|pose3)\.webp|lottery-mascot\/host-(spin|cheer|think)\.webp|favicon\/ghost-144\.png)$/
const pic = { status: 200, headers: { 'content-type': 'image/svg+xml', 'access-control-allow-origin': '*' }, body: '<svg xmlns="http://www.w3.org/2000/svg" width="340" height="340"/>' }
// 用 external 不用 images：分頁圖示的請求不算圖片，images 認不到
export default { origin: 'https://www.casper.tw', base: '/lottery-tool/', external: (q) => (IMAGES.test(q.url) ? pic : null) }
