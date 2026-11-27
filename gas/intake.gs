/**
 * 物件メール自動取込 — 取込キュー（スプレッドシート）→ 物件概要書アプリ への登録スクリプト
 *
 * 流れ:
 *   1. 毎朝 Claude が Gmail の物件紹介メールを読み、抜き出した物件データを
 *      このスプレッドシートの「取込キュー」シートに1物件1行で書き込む（status = pending）。
 *   2. このスクリプトが10分おきに pending の行を読み、アプリの api.php に
 *      「要確認」状態で新規登録し、元メールのPDF等をGmailから直接取得して添付する。
 *   3. 結果（done / duplicate / error）と登録先の物件IDを行に書き戻す。
 *
 * 物件データは Google と Xserver の間だけでやり取りされ、公開リポジトリ等には出ない。
 *
 * 初回設定:
 *   - スクリプトプロパティに API_URL（例: https://bukken.kit.tokyo/api.php）と
 *     API_TOKEN（server/config.php の API_TOKEN と同じ値）を登録する。
 *   - setup() を一度実行して権限を許可する（10分おきのトリガーが登録される）。
 *   - testConnection() で接続確認ができる。
 */

const QUEUE_SHEET = "取込キュー";
const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024; // api.php の上限と同じ
const ALLOWED_EXT = ["pdf", "jpg", "jpeg", "png", "gif", "webp"];

// 列の並び（1始まり）。シートの見出し行と一致させること。
const COL = {
  key: 1, // GmailメッセージID#連番（重複防止キー）
  queuedAt: 2,
  messageId: 3,
  from: 4,
  subject: 5,
  propertyJson: 6,
  attachments: 7, // 添付するファイル名（改行区切り。空なら添付なし、"*" なら全PDF）
  status: 8, // pending / done / duplicate / error / skip
  appId: 9,
  processedAt: 10,
  error: 11,
};
const HEADERS = [
  "key",
  "queuedAt",
  "gmailMessageId",
  "from",
  "subject",
  "propertyJson",
  "attachments",
  "status",
  "appPropertyId",
  "processedAt",
  "error",
];

function config_() {
  const props = PropertiesService.getScriptProperties();
  const url = props.getProperty("API_URL");
  const token = props.getProperty("API_TOKEN");
  if (!url || !token) {
    throw new Error("スクリプトプロパティ API_URL / API_TOKEN を設定してください。");
  }
  return { url, token };
}

function queueSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(QUEUE_SHEET);
  if (!sh) {
    sh = ss.insertSheet(QUEUE_SHEET);
  }
  if (sh.getLastRow() === 0) {
    sh.appendRow(HEADERS);
    sh.setFrozenRows(1);
  }
  return sh;
}

/** 初回に一度だけ実行: 権限の許可と、10分おきのトリガー登録 */
function setup() {
  queueSheet_();
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === "processQueue")
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("processQueue").timeBased().everyMinutes(10).create();
  // Gmail の権限もここで要求させる
  GmailApp.getAliases();
  Logger.log("セットアップ完了: 10分おきに processQueue が実行されます。");
}

/** 接続確認: 物件一覧の件数を表示する */
function testConnection() {
  const res = api_("get", { action: "list" });
  Logger.log("接続OK: 登録物件 " + (res.properties || []).length + " 件");
}

function api_(method, params, body) {
  const { url, token } = config_();
  const qs = Object.keys(params)
    .map((k) => encodeURIComponent(k) + "=" + encodeURIComponent(params[k]))
    .join("&");
  const options = {
    method: method,
    headers: { "X-Api-Token": token },
    muteHttpExceptions: true,
  };
  if (body !== undefined) {
    if (body && typeof body.getBytes === "function") {
      // ファイル（Blob）は multipart/form-data で送る。日本語のファイル名は multipart の
      // filename では「?」に化けるため、originalName フィールドでも送る
      options.payload = { file: body, originalName: body.getName() };
    } else {
      options.contentType = "application/json";
      options.payload = JSON.stringify(body);
    }
  }
  const res = UrlFetchApp.fetch(url + (url.indexOf("?") >= 0 ? "&" : "?") + qs, options);
  const code = res.getResponseCode();
  let json = null;
  try {
    json = JSON.parse(res.getContentText());
  } catch (e) {
    // ignore
  }
  if (code >= 300) {
    throw new Error("HTTP " + code + ": " + ((json && json.error) || res.getContentText().slice(0, 200)));
  }
  return json || {};
}

// ---- 既存物件との重複チェック ----
// 住所の表記ゆれ（全角半角・都道府県の有無・丁目/番/号とハイフン・漢数字・ツ/つ 等）を
// そろえて比較する。番地まで入っている住所どうしが一致するか、物件名が一致すれば
// 「既に登録済み」とみなす。丁目までしか無い住所だけでは判定しない（別物件の誤判定防止）。
const KANJI_NUM_ = { 〇: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };

function kanjiToNum_(s) {
  // 「二十三」「十」「十五」程度までの漢数字を算用数字にする
  return s.replace(/[〇一二三四五六七八九十]+/g, (m) => {
    if (m.indexOf("十") < 0) return m.split("").map((c) => KANJI_NUM_[c]).join("");
    const [a, b] = m.split("十");
    return String((a ? KANJI_NUM_[a] : 1) * 10 + (b ? KANJI_NUM_[b] : 0));
  });
}

function normAddress_(s) {
  let t = String(s || "").normalize("NFKC");
  t = t.replace(/\s/g, "").replace(/^(東京都|北海道|(?:京都|大阪)府|.{2,3}県)/, "");
  t = t.replace(/[ツッ]/g, "つ").replace(/[ヶケ]/g, "が").replace(/[‐－―ー−]/g, "-");
  t = kanjiToNum_(t);
  t = t.replace(/丁目/g, "-").replace(/番地?/g, "-").replace(/号/g, "");
  t = t.replace(/-+/g, "-").replace(/-$/, "");
  return t;
}

function hasBlockNumber_(norm) {
  // 「…町1-5-35」のように丁目の後ろに番地まである
  return /\d+-\d+/.test(norm);
}

function normName_(s) {
  return String(s || "")
    .normalize("NFKC")
    .replace(/[\s（）()「」【】・]/g, "")
    .replace(/[ツッ]/g, "つ")
    .replace(/[ヶケ]/g, "が");
}

function findExisting_(existing, property) {
  const addr = normAddress_(property.residentialAddress);
  const name = normName_(property.name);
  // 区分マンション（号室あり）は同じ建物の別住戸と住所が同じになるため、物件名だけで判定する
  const isUnit = (s) => /号室|区分/.test(String(s || ""));
  const unit = isUnit(property.name) || isUnit(property.propertyType);
  for (const p of existing) {
    const pAddr = normAddress_(p.residentialAddress || p.landNumber);
    if (!unit && !isUnit(p.name) && !isUnit(p.propertyType) && addr && hasBlockNumber_(addr) && pAddr && (pAddr === addr || pAddr.indexOf(addr) === 0 || addr.indexOf(pAddr) === 0) && hasBlockNumber_(pAddr)) {
      return p;
    }
    if (name && name.length >= 4 && normName_(p.name) === name) return p;
  }
  return null;
}

/** 10分おきに実行: pending の行をアプリに登録する */
function processQueue() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return; // 前回の実行がまだ動いている
  try {
    const sh = queueSheet_();
    const last = sh.getLastRow();
    if (last < 2) return;
    const rows = sh.getRange(2, 1, last - 1, HEADERS.length).getValues();
    if (!rows.some((r) => String(r[COL.status - 1]).trim() === "pending")) return;
    // 既存物件（手入力分・取込済み分とも）を1回だけ取得して重複チェックに使う
    const existing = (api_("get", { action: "list" }).properties || []).slice();
    const started = Date.now();

    for (let i = 0; i < rows.length; i++) {
      if (Date.now() - started > 4.5 * 60 * 1000) break; // GASの実行時間上限対策
      const row = rows[i];
      if (String(row[COL.status - 1]).trim() !== "pending") continue;
      const rowNo = i + 2;
      try {
        const result = registerRow_(row, existing);
        sh.getRange(rowNo, COL.status).setValue(result.exists ? "exists" : result.duplicate ? "duplicate" : "done");
        sh.getRange(rowNo, COL.appId).setValue(result.id);
        sh.getRange(rowNo, COL.error).setValue(result.warnings.join(" / "));
      } catch (e) {
        sh.getRange(rowNo, COL.status).setValue("error");
        sh.getRange(rowNo, COL.error).setValue(String(e && e.message ? e.message : e));
      }
      sh.getRange(rowNo, COL.processedAt).setValue(new Date());
      SpreadsheetApp.flush();
    }
  } finally {
    lock.releaseLock();
  }
}

function registerRow_(row, existing) {
  const key = String(row[COL.key - 1]).trim();
  const messageId = String(row[COL.messageId - 1]).trim();
  if (!key) throw new Error("key が空です");

  let property;
  try {
    property = JSON.parse(String(row[COL.propertyJson - 1]));
  } catch (e) {
    throw new Error("propertyJson が正しいJSONではありません: " + e.message);
  }

  // 既にアプリにある物件（住所の番地まで一致、または物件名が一致）は登録しない。
  // 同じメールの再実行（source.key 一致）は api.php 側で duplicate として扱う。
  const hit = existing ? findExisting_(existing, property) : null;
  if (hit) {
    return {
      id: hit.id,
      exists: true,
      warnings: ["登録済みの物件と重複のためスキップ: " + (hit.name || hit.residentialAddress || hit.id)],
    };
  }

  // メールに書かれた価格は「売買価格」ではなく社内用の「仕入れ値」に入れる
  // （売買価格は確認後に自分で決めて入れる運用）
  if (property.price && !property.purchasePrice) property.purchasePrice = property.price;
  delete property.price;

  // 取込の印（アプリ側で「要確認」一覧に出す）と、重複防止キーを必ず付ける
  property.intakeStatus = "pending";
  property.source = Object.assign({}, property.source || {}, {
    type: "gmail",
    key: key,
    messageId: messageId,
    url: (property.source && property.source.url) || gmailUrl_(messageId),
  });

  const created = api_("post", { action: "create" }, property);
  const id = created.property && created.property.id;
  if (!id) throw new Error("登録結果に物件IDがありません");
  // 同じ実行内で、同じ物件が別のメールから来た場合も重複として扱えるようにする
  if (existing && !created.duplicate) {
    existing.push({
      id: id,
      name: property.name,
      residentialAddress: property.residentialAddress,
    });
  }
  const warnings = [];
  if (created.duplicate) {
    return { id: id, duplicate: true, warnings: ["登録済みのためスキップ"] };
  }

  // 添付ファイル（元メールから直接取得）
  const wanted = String(row[COL.attachments - 1] || "")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (wanted.length > 0 && messageId) {
    const msg = GmailApp.getMessageById(messageId);
    const atts = msg.getAttachments({ includeInlineImages: false });
    const all = wanted.indexOf("*") >= 0;
    wanted
      .filter((w) => w !== "*")
      .forEach((w) => {
        if (!atts.some((a) => a.getName() === w)) warnings.push("添付が見つかりません: " + w);
      });
    atts
      .filter((a) => (all ? /\.pdf$/i.test(a.getName()) : wanted.indexOf(a.getName()) >= 0))
      .forEach((a) => {
        const ext = (a.getName().split(".").pop() || "").toLowerCase();
        if (ALLOWED_EXT.indexOf(ext) < 0) {
          warnings.push("対応外の形式のため未添付: " + a.getName());
          return;
        }
        if (a.getSize() > MAX_ATTACHMENT_BYTES) {
          warnings.push("20MB超のため未添付: " + a.getName());
          return;
        }
        try {
          api_("post", { action: "uploadAttachment", id: id }, a.copyBlob().setName(a.getName()));
        } catch (e) {
          warnings.push("添付失敗: " + a.getName() + "（" + e.message + "）");
        }
      });
  }
  return { id: id, duplicate: false, warnings: warnings };
}

function gmailUrl_(messageId) {
  return messageId ? "https://mail.google.com/mail/u/0/#all/" + messageId : "";
}

/**
 * 一度だけ実行: これまでにメールから取り込んだ物件の「価格」を「仕入れ値」に移す。
 * 仕入れ値が空で価格が入っている取込物件だけが対象（手入力の物件は触らない）。
 */
function migrateIntakePriceToPurchase() {
  const list = api_("get", { action: "list" }).properties || [];
  let moved = 0;
  list
    .filter((s) => s.intakeStatus)
    .forEach((s) => {
      const p = api_("get", { action: "get", id: s.id }).property;
      if (!p || !p.source || !p.price || p.purchasePrice) return;
      api_("post", { action: "update", id: p.id }, { purchasePrice: p.price, price: "", expectedVersion: p.version });
      moved++;
    });
  Logger.log("仕入れ値に移した物件: " + moved + " 件");
}

/**
 * 一度だけ実行: 取込時に「??.pdf」のように化けて保存された添付ファイル名を、
 * 取込キューの attachments 列（元のファイル名）から直す。
 */
function repairAttachmentNames() {
  const sh = queueSheet_();
  const last = sh.getLastRow();
  if (last < 2) return;
  const rows = sh.getRange(2, 1, last - 1, HEADERS.length).getValues();
  let fixed = 0;
  rows.forEach((row) => {
    const status = String(row[COL.status - 1]).trim();
    const id = String(row[COL.appId - 1]).trim();
    if (status !== "done" || !id) return;
    const wanted = String(row[COL.attachments - 1] || "")
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => s && s !== "*");
    if (wanted.length === 0) return;
    let p;
    try {
      p = api_("get", { action: "get", id: id }).property;
    } catch (e) {
      return; // 削除済みの物件など
    }
    const broken = (p.attachments || []).filter((a) => /\?/.test(a.originalName || ""));
    broken.forEach((a, i) => {
      // 拡張子が同じで、順番が対応するファイル名を当てる
      const ext = (a.filename.split(".").pop() || "").toLowerCase();
      const candidates = wanted.filter((w) => (w.split(".").pop() || "").toLowerCase() === ext);
      const name = candidates[i] || candidates[0];
      if (!name) return;
      api_("post", { action: "renameAttachment", id: id, attachmentId: a.id }, { originalName: name });
      fixed++;
    });
  });
  Logger.log("ファイル名を直した添付: " + fixed + " 件");
}
