import { ArrowLeft, Pencil, Printer } from "lucide-react";
import {
  buildingsOf,
  coverageRatioPartsOf,
  landAreaPartsOf,
  landNumbersOf,
  manYen,
  pdfFileNameOf,
  purchaseUnitPrices,
  photosOf,
  rentRollTotals,
  ROAD_DIRECTIONS,
  roadPartsOf,
  surfaceYield,
  toNumber,
  yen,
} from "../model";
import { attachmentUrl } from "../api";
import tokyokitLogo from "../assets/tokyokit-logo.png";
import LocationMap from "./LocationMap";
import IntakeSourceBox from "./IntakeSourceBox";

function Row({ label, value, bold, big }) {
  return (
    <div className="sheet-row">
      <div className="label">{label}</div>
      <div className="value" style={{ fontWeight: bold ? "bold" : "normal", fontSize: big ? 16 : undefined, color: big ? "var(--brand)" : undefined }}>
        {value || "-"}
      </div>
    </div>
  );
}

export default function PropertyView({ property, onBack, onEdit, onConfirmIntake, confirming }) {
  const p = property;
  const unitPrices = purchaseUnitPrices(p);
  const totals = rentRollTotals(p.rentRoll || []);
  const y = surfaceYield(totals.annual, p.price);
  // 想定レントロール：全行が空欄・0（面積・賃料・共益費・保証金がすべて0、部屋Noも空）の場合は
  // 表示・PDF出力ともに省略する（節番号も詰める）。
  const hasRentRoll =
    Array.isArray(p.rentRoll) &&
    p.rentRoll.length > 0 &&
    (totals.areaM2 > 0 ||
      totals.areaTsubo > 0 ||
      totals.rent > 0 ||
      totals.cam > 0 ||
      totals.deposit > 0 ||
      p.rentRoll.some((r) => String(r.room || "").trim() !== ""));
  const landAreaParts = landAreaPartsOf(p);
  const roadParts = roadPartsOf(p);
  const coverageRatioParts = coverageRatioPartsOf(p);
  const roadSummary = ROAD_DIRECTIONS.map(({ key, label }) => (roadParts[key] ? `${label}：${roadParts[key]}` : null))
    .filter(Boolean)
    .join("　");
  const buildings = buildingsOf(p);
  // 建物の情報が何も入力されていない物件（土地など）は「建物概要」の節を出さない。
  const hasBuilding = buildings.some(
    (b) =>
      b.houseNumber ||
      b.structure ||
      b.buildingUse ||
      b.totalFloorArea ||
      b.builtDate ||
      b.permitNumbers ||
      (b.floors || []).some((f) => f.name || f.area)
  );
  const photos = photosOf(p);
  const photoIdSet = new Set(photos.map((ph) => ph.id));
  // 写真以外の添付は、「その他資料」に入れたもの（otherFiles）と、社内用メモ内の社内用資料に分ける
  const otherFileIds = new Set(Array.isArray(p.otherFiles) ? p.otherFiles : []);
  const otherAttachments = (p.attachments || []).filter((a) => !photoIdSet.has(a.id) && !otherFileIds.has(a.id));
  const extraFiles = (p.attachments || []).filter((a) => !photoIdSet.has(a.id) && otherFileIds.has(a.id));
  // 節番号：建物概要・レントロール・住戸別価格表・写真の有無に応じて順に振る。
  const SECTION_NUMBERS = ["１", "２", "３", "４", "５", "６", "７", "８"];
  let nextSection = 0;
  const takeSection = () => SECTION_NUMBERS[nextSection++];
  const basicNumber = takeSection();
  const buildingNumber = hasBuilding ? takeSection() : null;
  const priceNumber = takeSection();
  const rentRollNumber = hasRentRoll ? takeSection() : null;
  const unitsNumber = p.units && p.units.length > 0 ? takeSection() : null;
  const photoNumber = photos.length > 0 ? takeSection() : null;
  const mapNumber = takeSection();

  const handlePrint = () => {
    const originalTitle = document.title;
    document.title = pdfFileNameOf(p);
    const restore = () => {
      document.title = originalTitle;
      window.removeEventListener("afterprint", restore);
    };
    window.addEventListener("afterprint", restore);
    // 写真の読み込みが終わってから印刷ダイアログを開く（未読込だとPDFに空白で出るため）
    const pending = Array.from(document.querySelectorAll(".sheet img")).filter((img) => !img.complete);
    if (pending.length === 0) {
      window.print();
      return;
    }
    const done = (img) =>
      new Promise((resolve) => {
        img.addEventListener("load", resolve, { once: true });
        img.addEventListener("error", resolve, { once: true });
      });
    Promise.race([
      Promise.all(pending.map(done)),
      new Promise((resolve) => setTimeout(resolve, 8000)),
    ]).then(() => window.print());
  };

  return (
    <div>
      <div className="sheet-toolbar no-print">
        <button className="btn secondary" onClick={onBack}>
          <ArrowLeft size={16} /> 一覧に戻る
        </button>
        <button className="btn secondary" onClick={onEdit}>
          <Pencil size={16} /> 編集
        </button>
        <button className="btn" onClick={handlePrint}>
          <Printer size={16} /> 印刷／PDF保存
        </button>
      </div>

      <IntakeSourceBox property={p} onConfirm={onConfirmIntake} confirming={confirming} />

      <div className="sheet">
        {/* 印刷時は table の tfoot（ページごとに繰り返される）に帯を入れ、全ページの最下部に帯を出す */}
        <table className="sheet-frame">
          <tbody>
            <tr>
              <td>
        <div className="sheet-title">
          物件概要書　Property Outline Document
          <span className="maruhi" aria-label="マル秘">秘</span>
        </div>
        <div className="sheet-subtitle">{p.name}</div>

        <div className="sheet-section">
          <h3>{basicNumber}．物件基本情報</h3>
          <Row label="物件種別" value={p.propertyType} />
          <Row label="所在（地番）" value={landNumbersOf(p).filter(Boolean).join("、")} />
          <Row label="住居表示" value={p.residentialAddress} />
          <Row label="交通" value={p.access} />
          <Row label="地目／土地権利" value={[p.landUse, p.landRight].filter(Boolean).join("／")} />
          <Row label="地積（公簿）" value={landAreaParts.landAreaPublic} />
          <Row label="地積（実測）" value={landAreaParts.landAreaSurveyed} />
          <Row label="道路" value={roadSummary} />
          <Row label="用途地域" value={p.zoning} />
          <Row label="建蔽率" value={coverageRatioParts.buildingCoverage} />
          <Row label="容積率" value={coverageRatioParts.floorAreaRatio} />
          <Row label="防火指定" value={p.fireProtection} />
        </div>

        {hasBuilding && (
        <div className="sheet-section">
          <h3>{buildingNumber}．建物概要</h3>
          {buildings.map((b, i) => (
            <div key={i}>
              {buildings.length > 1 && (
                <div
                  style={{
                    background: "var(--gray)",
                    fontWeight: "bold",
                    fontSize: 12,
                    padding: "4px 12px",
                    borderBottom: "1px solid var(--border)",
                  }}
                >
                  建物{i + 1}
                </div>
              )}
              <Row label="家屋番号" value={b.houseNumber} />
              <Row label="構造" value={b.structure} />
              <Row label="用途" value={b.buildingUse} />
              <Row label="延床面積" value={b.totalFloorArea} />
              <Row label="築年月" value={b.builtDate} />
              <Row label="建築確認／検査済証" value={b.permitNumbers} />
              <Row
                label="階層別面積"
                value={(b.floors || []).map((f) => `${f.name}：${f.area}`).join("　/　")}
              />
            </div>
          ))}
        </div>
        )}

        <div className="sheet-section sheet-price">
          <h3>{priceNumber}．価格・収益</h3>
          <Row label="価格" value={p.price} bold big />
          <Row label="年間収益" value={p.annualIncome} bold />
          <Row label="現況" value={p.status} />
          <Row label="引渡" value={p.handover} />
          <Row label="備考" value={p.notes} />
          {totals.total > 0 && (
            <>
              <Row label="満室想定月額（税抜・共益費込）" value={yen(totals.total)} />
              <Row label="満室想定年額（税抜・共益費込）" value={yen(totals.annual)} bold />
              <Row
                label="表面利回り（満室想定）"
                value={y !== null ? `${y.toFixed(2)}%` : "価格未入力"}
                bold
              />
            </>
          )}
        </div>

        {hasRentRoll && (
          <div className="sheet-section">
            <h3>{rentRollNumber}．想定レントロール</h3>
            <div style={{ padding: 12, overflowX: "auto" }}>
              <table className="sheet-rentroll">
                <thead>
                  <tr>
                    <th>部屋No</th><th>用途</th><th>契約面積(㎡)</th><th>契約面積(坪)</th>
                    <th>賃料(税抜)</th><th>共益費(税抜)</th><th>賃料+共益費</th><th>坪単価</th>
                    <th>保証金</th><th>現況/備考</th>
                  </tr>
                </thead>
                <tbody>
                  {p.rentRoll.map((r, i) => {
                    const sum = toNumber(r.rent) + toNumber(r.cam);
                    const tsubo = toNumber(r.areaTsubo);
                    return (
                      <tr key={i}>
                        <td>{r.room}</td>
                        <td>{r.use}</td>
                        <td>{r.areaM2}㎡</td>
                        <td>{r.areaTsubo}坪</td>
                        <td>{yen(r.rent)}</td>
                        <td>{yen(r.cam)}</td>
                        <td>{yen(sum)}</td>
                        <td>{tsubo ? `@${yen(Math.round(sum / tsubo))}/坪` : "-"}</td>
                        <td>{r.deposit ? yen(r.deposit) : "-"}</td>
                        <td>{r.status}</td>
                      </tr>
                    );
                  })}
                  <tr className="total">
                    <td colSpan={2}>合計</td>
                    <td>{totals.areaM2.toFixed(2)}㎡</td>
                    <td>{totals.areaTsubo.toFixed(2)}坪</td>
                    <td>{yen(totals.rent)}</td>
                    <td>{yen(totals.cam)}</td>
                    <td>{yen(totals.total)}</td>
                    <td>
                      {totals.areaTsubo ? `@${yen(Math.round(totals.total / totals.areaTsubo))}/坪` : "-"}
                    </td>
                    <td>{yen(totals.deposit)}</td>
                    <td></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        {p.units && p.units.length > 0 && (
          <div className="sheet-section sheet-units">
            <h3>
              {unitsNumber}．住戸別価格表
              <span className="maruhi" aria-label="マル秘">秘</span>
            </h3>
            <div style={{ padding: 12 }}>
              <table className="sheet-rentroll">
                <thead>
                  <tr>
                    <th>階</th><th>号室</th><th>タイプ</th><th>間取り</th><th>専有面積</th><th>価格</th><th>管理費等（月額）</th>
                  </tr>
                </thead>
                <tbody>
                  {p.units.map((u, i) => (
                    <tr key={i}>
                      <td>{u.floor}</td>
                      <td>{u.room}</td>
                      <td>{u.type}</td>
                      <td>{u.layout}</td>
                      <td>{u.area}</td>
                      <td style={{ fontWeight: "bold" }}>{u.price || "-"}</td>
                      <td>{u.fee}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {photos.length > 0 && (
          <div className="sheet-section sheet-photos">
            <h3>{photoNumber}．物件写真</h3>
            <div className="photo-grid">
              {photos.map((ph, idx) => (
                <figure key={ph.id} className="photo-item">
                  <div className="photo-frame">
                    <img
                      src={attachmentUrl(p.id, ph.id)}
                      alt={ph.caption || `物件写真${idx + 1}`}
                      loading="eager"
                    />
                  </div>
                  <figcaption>{ph.caption || "\u00a0"}</figcaption>
                </figure>
              ))}
            </div>
          </div>
        )}

        <LocationMap property={p} number={mapNumber} />

        <div className="sheet-section no-print internal-only">
          <h3>社内用メモ（印刷・PDF出力には反映されません）</h3>
          <Row label="ルート" value={p.route} />
          <Row label="仕入れ値" value={p.purchasePrice} />
          <Row label="坪単価" value={manYen(unitPrices.perTsubo)} />
          <Row label="一種単価" value={manYen(unitPrices.isshu)} />
          <Row label="取引条件" value={p.dealTerms} />
          <Row label="その他備考" value={p.otherNotes} />
          {otherAttachments.length > 0 && (
            <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ fontWeight: 600, fontSize: 13 }}>社内用資料</div>
              {otherAttachments.map((a) => (
                <a
                  key={a.id}
                  href={attachmentUrl(p.id, a.id)}
                  target="_blank"
                  rel="noreferrer"
                  style={{ fontSize: 13 }}
                >
                  {a.originalName}
                </a>
              ))}
            </div>
          )}
        </div>

        {extraFiles.length > 0 && (
          <div className="sheet-section no-print">
            <h3>その他資料（印刷・PDF出力には反映されません）</h3>
            <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 6 }}>
              {extraFiles.map((a) => (
                <a
                  key={a.id}
                  href={attachmentUrl(p.id, a.id)}
                  target="_blank"
                  rel="noreferrer"
                  style={{ fontSize: 13 }}
                >
                  {a.originalName}
                </a>
              ))}
            </div>
          </div>
        )}

              </td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <td>
        <div className="sheet-band">
          <div className="sheet-band-logo">
            <img src={tokyokitLogo} alt="TOKYO KIT" className="sheet-band-logo-img" />
          </div>
          <div className="sheet-band-info">
            <div className="sheet-band-company">tokyokit株式会社</div>
            <div className="sheet-band-details">
              <div>〒230-0078　神奈川県横浜市鶴見区岸谷3-6-33</div>
              <div>
                Tel　：　<span className="band-link">080-8072-2762</span>　（担当者）
              </div>
              <div>Fax　：　045-330-4295</div>
              <div>神奈川県知事（1）第32139号</div>
            </div>
          </div>
          <div className="sheet-band-table">
            <div className="sheet-band-row">
              <div className="sheet-band-label">取引形態</div>
              <div className="sheet-band-value">{p.dealType || "-"}</div>
            </div>
            <div className="sheet-band-row">
              <div className="sheet-band-label">担当者</div>
              <div className="sheet-band-value">{p.contactPerson || "-"}</div>
            </div>
          </div>
        </div>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
