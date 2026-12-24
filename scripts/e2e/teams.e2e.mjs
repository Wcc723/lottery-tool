// 分組頁的操作測試（原型 test/teams.test.mjs 的頁面測試改寫）：範例、開始分組、一鍵改好、分每組幾人、清空、名字當文字、
// 複製與 CSV、只重分一組、投影（開、Esc 關、焦點回來）、新增與刪除條件、自動保存（重新整理後還原、清除進度）、
// en 頁的範例、375px 觸控。每一段都檢查沒有 console 錯誤與 hydration 問題。
// 先 npm run build:preview（en 頁只在 preview 產生）；本機 node scripts/e2e.mjs teams（headless Chrome，一次一個、低優先權）。
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ZH = '/lottery-tool/teams/'
const EN = '/lottery-tool/en/teams/'
const KEY = 'cs-lottery-tool-teams'
const EN_KEY = 'cs-lottery-tool-en-teams'

export default async ({ browser, assert, log }) => {
  const p = await browser.newPage({ width: 1280, height: 900 })
  const text = (sel) => p.evaluate((s) => document.querySelector(s)?.textContent?.trim() ?? null, sel)
  const texts = (sel) => p.evaluate((s) => Array.from(document.querySelectorAll(s)).map((e) => e.textContent.trim()), sel)
  const cards = (scope = '.lt-teams-results') => p.evaluate((s) => Array.from(document.querySelectorAll(`${s} .lt-teams-gcard`))
    .map((c) => Array.from(c.querySelectorAll('li')).map((li) => li.textContent.trim())), scope)
  const setList = (value) => p.evaluate((v) => {
    const el = document.getElementById('lt-teams-list')
    el.value = v
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }, value)
  const groupOf = (groups, name) => groups.findIndex((g) => g.includes(name))
  const live = async () => { // 播報先清空、30 ms 後才放字：等到有字
    await p.waitFor(() => !!document.querySelector('body > [data-lt-live]')?.textContent)
    return p.evaluate(() => document.querySelector('body > [data-lt-live]').textContent)
  }
  /** 進度會自動保存：要從範例開始的段落，先到別頁清掉再開 */
  const fresh = async (path) => {
    await p.goto('/lottery-tool/wheel/')
    await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('cs-lottery-tool-')) localStorage.removeItem(k); return true })
    await p.goto(path)
  }
  /** 範例預設沒有條件：把範例名單加上三種條件（不同組、平均分、同一組）存起來再打開，當成使用者上次留下的進度 */
  const withRules = async (path, key, { prefix, column, together }) => {
    await fresh(path)
    const listText = await p.evaluate(() => document.getElementById('lt-teams-list').value)
    const names = (s) => s.split('').map((c) => ({ name: prefix + c, nth: 0 }))
    await p.goto('/lottery-tool/wheel/')
    await p.evaluate((k, v) => { localStorage.setItem(k, JSON.stringify(v)); return true }, key, {
      v: 1, savedAt: new Date().toISOString(),
      data: {
        listText, split: 'count', count: 6, size: 4, sample: null, result: null,
        rules: [{ kind: 'apart', names: names('CGP') }, { kind: 'balance', column, col: 1 }, { kind: 'together', names: names(together) }],
      },
    })
    await p.goto(path)
    await p.waitFor(() => document.querySelectorAll('.lt-teams-rule').length === 3)
  }
  const zhRules = () => withRules(ZH, KEY, { prefix: '用戶 ', column: '班級', together: 'FMONL' })

  // ── 範例 ──────────────────────────────────────────────────────────────
  await p.goto(ZH)
  assert.deepEqual(p.problems(), [], '載入沒有錯誤')
  const list = await p.evaluate(() => document.getElementById('lt-teams-list').value.split('\n'))
  assert.equal(list[0], '姓名,班級')
  assert.equal(list[1], '用戶 A,甲班')
  assert.equal(list.length, 25)
  assert.equal(await text('.lt-teams__pill'), '24 人')
  assert.equal(await text('.lt-teams__found'), '偵測到 2 欄：姓名、班級')
  assert.equal(await text('#lt-teams-summary'), '24 人分成 6 組，每組剛好 4 人。')
  assert.equal(await text('.lt-teams__col--list .lt-teams__badge'), '範例')
  assert.equal(await p.evaluate(() => document.querySelectorAll('.lt-teams-rule').length), 0, '範例沒有條件')
  let groups = await cards()
  assert.deepEqual(groups.map((g) => g.length), [4, 4, 4, 4, 4, 4])
  assert.ok(groups.flat().every((n) => /^用戶 [A-Z]$/.test(n)), '只有假名字')
  assert.equal(await p.evaluate(() => document.querySelector('.lt-teams-gcard__redo').getAttribute('aria-label')), '只重分第 1 組')
  assert.ok(!/[—–]/.test(await text('.lt-teams')), '沒有破折號')
  log('範例與範例結果')

  // ── 三種條件、開始分組 ────────────────────────────────────────────────
  await zhRules()
  assert.deepEqual(await p.evaluate(() => Array.from(document.querySelectorAll('.lt-teams-rule')).map((r) => r.dataset.kind)), ['apart', 'balance', 'together'])
  assert.equal(await p.evaluate(() => document.querySelectorAll('.lt-teams-rule.is-error').length), 1)
  assert.match(await text('.lt-teams-rule.is-error'), /未套用/)
  assert.match(await text('.lt-teams-rule.is-error .lt-teams-alert'), /5 個人放不進同一組。分 6 組時每組只有 4 人。改成分 5 組就放得下/)
  assert.equal(await text('.lt-teams-alert__fix'), '改成分 5 組')
  await p.click('.lt-teams__start')
  await p.waitFor(() => /分好了：6 組，共 24 人。/.test(Array.from(document.querySelectorAll('[data-lt-live]')).map((e) => e.textContent).join('')))
  groups = await cards()
  assert.equal(new Set(groups.flat()).size, 24)
  assert.equal(new Set(['用戶 C', '用戶 G', '用戶 P'].map((n) => groupOf(groups, n))).size, 3, '不同組成立')
  assert.deepEqual(await texts('.lt-teams-results .lt-teams-gcard__foot'), Array(6).fill('甲班 2、乙班 2'))
  assert.equal(await text('.lt-teams-results__applied'), '已套用：用戶 C、用戶 G、用戶 P分在不同組，每組甲班、乙班各 2 人。')
  assert.equal(await text('.lt-teams-results__off'), '「同一組」那條未套用，原因寫在上面的條件裡。')
  log('開始分組')

  // ── 一鍵改好 ──────────────────────────────────────────────────────────
  await p.click('.lt-teams-alert__fix')
  assert.equal(await p.evaluate(() => document.getElementById('lt-teams-n').value), '5')
  assert.equal(await p.evaluate(() => document.activeElement?.id), 'lt-teams-n', '焦點移到組數')
  assert.equal(await text('#lt-teams-summary'), '24 人分成 5 組：4 組 5 人，1 組 4 人。')
  assert.equal(await p.evaluate(() => document.querySelectorAll('.lt-teams-rule.is-error').length), 0)
  assert.ok(await text('.lt-teams-results__stale'), '舊結果標成設定改過了')
  await p.click('.lt-teams__start')
  groups = await cards()
  assert.equal(groups.length, 5)
  assert.equal(new Set(['用戶 F', '用戶 M', '用戶 O', '用戶 N', '用戶 L'].map((n) => groupOf(groups, n))).size, 1, '同一組成立')
  assert.equal(await text('.lt-teams-results__off'), null)
  assert.equal(await text('.lt-teams-results__stale'), null)
  log('一鍵改好')

  // ── 分每組幾人、不合的數字 ────────────────────────────────────────────
  await p.click('.lt-teams .lt-seg__item:nth-of-type(2) .lt-chip')
  assert.equal(await text('.lt-teams__steplabel'), '每組人數')
  assert.equal(await p.evaluate(() => document.getElementById('lt-teams-n').value), '4')
  assert.equal(await text('#lt-teams-summary'), '每組 4 人，24 人剛好分成 6 組。')
  await p.click('.lt-teams__stepper .lt-teams__iconbtn:last-child')
  assert.equal(await text('#lt-teams-summary'), '每組 5 人，24 人分成 5 組，最後一組 4 人。')
  await p.evaluate(() => { const el = document.getElementById('lt-teams-n'); el.focus(); el.select() })
  await p.type('30')
  assert.equal(await text('#lt-teams-summary'), '名單只有 24 人，不夠每組 30 人。')
  assert.equal(await p.evaluate(() => document.getElementById('lt-teams-n').getAttribute('aria-invalid')), 'true')
  await p.click('.lt-teams__start')
  assert.match(await text('.lt-teams-results__error'), /不夠每組 30 人/)
  assert.equal(await p.evaluate(() => document.querySelectorAll('.lt-teams-results .lt-teams-gcard').length), 0, '做不到時沒有組卡')
  log('分每組幾人')

  // ── 清空、空狀態 ──────────────────────────────────────────────────────
  await fresh(ZH)
  await p.click('.lt-teams__col--list .lt-teams__textbtn')
  assert.equal(await p.evaluate(() => document.getElementById('lt-teams-list').value), '')
  assert.equal(await p.evaluate(() => document.activeElement?.id), 'lt-teams-list')
  assert.equal(await text('.lt-teams__pill'), '0 人')
  assert.ok(await text('.lt-teams-results__empty'))
  assert.equal(await p.evaluate(() => document.querySelectorAll('.lt-teams-rule').length), 0)
  assert.ok(await text('.lt-teams__rules-empty'))
  await p.click('.lt-teams__start')
  assert.equal(await text('.lt-teams-results__error'), '先貼上名單。')
  log('清空')

  // ── 名字一律當文字 ────────────────────────────────────────────────────
  await p.click('.lt-teams .lt-seg__item:nth-of-type(1) .lt-chip')
  await setList('<img src=x onerror=alert(1)>\n<b>用戶 B</b>\n用戶 C\n用戶 D\n用戶 E\n用戶 F')
  await p.evaluate(() => { const el = document.getElementById('lt-teams-n'); el.value = '2'; el.dispatchEvent(new Event('input', { bubbles: true })) })
  await p.click('.lt-teams__start')
  groups = await cards()
  assert.ok(groups.flat().includes('<img src=x onerror=alert(1)>'))
  assert.equal(await p.evaluate(() => document.querySelectorAll('.lt-teams-gcard img, .lt-teams-gcard b').length), 0)
  log('名字當文字')

  // ── 複製、CSV、只重分一組 ─────────────────────────────────────────────
  await zhRules()
  await p.click('.lt-teams__start')
  await p.waitFor(() => document.querySelectorAll('.lt-teams-results .lt-teams-gcard').length === 6)
  await p.click('.lt-teams-results__actions button:first-child')
  const copied = await p.evaluate(() => navigator.clipboard.readText())
  assert.match(copied.split('\n')[0], /^分組結果（6 組，共 24 人）$/)
  assert.match(copied.split('\n')[1], /^第 1 組：用戶 [A-Z]、/)
  await p.click('.lt-teams-results__actions button:nth-child(2)')
  const [file] = await browser.downloaded({ count: 1 })
  assert.match(file, /^lottery-tool-teams-\d{8}-\d{4}\.csv$/)
  const csv = readFileSync(join(browser.downloadDir, file), 'utf8')
  assert.equal(csv.charCodeAt(0), 0xFEFF, 'CSV 開頭有 BOM')
  assert.equal(csv.slice(1).split('\r\n')[0], '組別,順序,姓名,班級')
  assert.match(csv.split('\r\n')[1], /^第 1 組,1,用戶 [A-Z],(甲班|乙班)$/)
  const before = await cards()
  await p.click('.lt-teams-results [data-redo="2"]')
  const after = await cards()
  assert.notDeepEqual(after[2], before[2])
  assert.deepEqual(await texts('.lt-teams-results .lt-teams-gcard__foot'), Array(6).fill('甲班 2、乙班 2'), '平均分照樣成立')
  assert.equal(new Set(['用戶 C', '用戶 G', '用戶 P'].map((n) => groupOf(after, n))).size, 3, '不同組照樣成立')
  assert.equal(await p.evaluate(() => document.activeElement?.getAttribute('data-redo')), '2', '焦點留在同一個按鈕')
  assert.match(await live(), /第 3 組/)
  log('複製、CSV、只重分一組')

  // ── 投影 ──────────────────────────────────────────────────────────────
  await p.click('.lt-teams-results__present')
  await p.waitFor(() => document.querySelector('dialog.lt-stage')?.open && document.querySelectorAll('dialog.lt-stage .lt-teams-gcard').length === 6)
  assert.equal(await p.evaluate(() => document.activeElement?.textContent?.trim()), '結束投影')
  await p.click('dialog.lt-stage [data-redo="0"]')
  await p.waitFor(() => /第 1 組/.test(document.querySelector('dialog.lt-stage [data-lt-live]')?.textContent ?? ''))
  await p.key('Escape')
  await p.waitFor(() => !document.querySelector('dialog.lt-stage')?.open)
  assert.ok(await p.evaluate(() => document.activeElement?.classList.contains('lt-teams-results__present')), '焦點回到投影鈕')
  log('投影')

  // ── 新增、編輯、刪除條件 ──────────────────────────────────────────────
  await p.click('.lt-teams__add')
  await p.waitFor(() => document.querySelector('dialog.lt-teams-dlg')?.open)
  await p.click('dialog.lt-teams-dlg .lt-teams-dlg__choice:nth-of-type(2)')
  await p.click('dialog.lt-teams-dlg button[type="submit"]')
  assert.equal(await text('.lt-teams-dlg__error'), '至少選 2 位。')
  await p.evaluate(() => { const s = document.querySelector('dialog.lt-teams-dlg input[type="search"]'); s.value = '用戶 X'; s.dispatchEvent(new Event('input', { bubbles: true })) })
  assert.equal(await p.evaluate(() => document.querySelectorAll('dialog.lt-teams-dlg .lt-teams-dlg__pick').length), 1, '找名字')
  await p.click('dialog.lt-teams-dlg .lt-teams-dlg__pick input')
  await p.evaluate(() => { const s = document.querySelector('dialog.lt-teams-dlg input[type="search"]'); s.value = ''; s.dispatchEvent(new Event('input', { bubbles: true })) })
  await p.click('dialog.lt-teams-dlg .lt-teams-dlg__pick:first-child input')
  await p.click('dialog.lt-teams-dlg button[type="submit"]')
  await p.waitFor(() => !document.querySelector('dialog.lt-teams-dlg')?.open)
  assert.equal(await p.evaluate(() => document.querySelectorAll('.lt-teams-rule').length), 4)
  assert.deepEqual(await texts('.lt-teams-rule:last-child .lt-teams-chip'), ['用戶 A', '用戶 X'])
  assert.ok(await p.evaluate(() => document.activeElement?.classList.contains('lt-teams__add')), '焦點回到新增條件')
  await p.click('.lt-teams-rule:last-child .lt-teams-rule__del')
  assert.equal(await p.evaluate(() => document.querySelectorAll('.lt-teams-rule').length), 3)
  assert.ok(await p.evaluate(() => document.activeElement?.classList.contains('lt-teams__add')), '刪掉後焦點在新增條件')
  log('新增、刪除條件')

  // ── 自動保存：不用勾選就存、重新整理還原、「清除進度」先問再刪、回到範例 ──
  await setList('姓名,班級\n用戶 A,甲班\n用戶 B,乙班\n用戶 C,甲班\n用戶 D,乙班')
  await p.waitFor((k) => (JSON.parse(localStorage.getItem(k) ?? 'null')?.data?.listText ?? '').split('\n').length === 5, { args: [KEY] })
  assert.ok(await p.evaluate(() => Object.keys(localStorage).every((k) => k.startsWith('cs-lottery-tool-') || k === 'casper-theme')), '只寫這支工具自己的 key')
  await p.goto(ZH)
  await p.waitFor(() => document.getElementById('lt-teams-list').value.split('\n').length === 5)
  assert.equal(await text('.lt-teams__pill'), '4 人')
  await p.click('.lt-teams__save .lt-savebar__clear')
  await p.waitFor('dialog[open] .lt-dialog__actions')
  await p.evaluate(() => { document.querySelector('dialog[open] .lt-dialog__actions .b3d').click(); return true })
  await p.waitFor((k) => localStorage.getItem(k) === null, { args: [KEY] })
  assert.equal(await text('.lt-teams__pill'), '24 人', '清除後回到範例')
  assert.deepEqual(p.problems(), [], '繁中頁沒有錯誤')
  log('自動保存、還原、清除進度')

  // ── en ────────────────────────────────────────────────────────────────
  await fresh(EN)
  assert.equal(await text('.lt-teams__pill'), '25 students')
  assert.equal(await text('.lt-teams__found'), '2 columns: Name, Homeroom')
  assert.equal(await text('#lt-teams-summary'), '25 students split into 6 groups: 5 groups of 4 and 1 group of 5.')
  assert.equal(await text('.lt-teams__col--list .lt-teams__badge'), 'Sample')
  groups = await cards()
  assert.deepEqual(groups.map((g) => g.length), [5, 4, 4, 4, 4, 4])
  assert.ok(groups.flat().every((n) => /^Student [A-Z]$/.test(n)))
  assert.equal(await p.evaluate(() => document.querySelector('.lt-teams__steps').getAttribute('aria-label')), 'Group setup')
  await withRules(EN, EN_KEY, { prefix: 'Student ', column: 'Homeroom', together: 'FMONLK' })
  assert.match(await text('.lt-teams-rule.is-error .lt-teams-alert'), /These 6 students won’t fit in one group\. With 6 groups, the largest group fits 5 students\./)
  assert.equal(await text('.lt-teams-alert__fix'), 'Use 4 groups')
  assert.deepEqual(p.problems(), [], 'en 頁沒有錯誤')
  log('en 範例')

  // ── 375px 觸控 ────────────────────────────────────────────────────────
  const m = await browser.newPage({ width: 375, height: 760, mobile: true, scale: 2 })
  await m.goto(ZH)
  assert.ok(await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), '沒有橫向捲動')
  const startW = await m.evaluate(() => document.querySelector('.lt-teams__start').getBoundingClientRect().width)
  const colW = await m.evaluate(() => document.querySelector('.lt-teams__col--method').getBoundingClientRect().width)
  assert.ok(Math.abs(startW - colW) < 2, '開始分組在手機上整排')
  await m.tap('.lt-teams__start')
  await m.waitFor(() => /分好了/.test(Array.from(document.querySelectorAll('[data-lt-live]')).map((e) => e.textContent).join('')))
  assert.ok(await m.evaluate(() => getComputedStyle(document.querySelector('.lt-teams__start')).position !== 'fixed'), '沒有固定在視窗底部的列')
  assert.deepEqual(m.problems(), [], '手機沒有錯誤')
  await m.close()
  log('375px 觸控')
  await p.close()
}
