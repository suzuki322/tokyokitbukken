import { useEffect, useRef, useState } from "react";
import { Plus, Trash2, Save, ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import {
  accessPartsOf,
  buildingsOf,
  coverageRatioPartsOf,
  emptyBuilding,
  emptyProperty,
  emptyRentRow,
  emptyUnitRow,
  landAreaPartsOf,
  landNumbersOf,
  manYen,
  MAX_PHOTOS,
  purchaseUnitPrices,
  photosOf,
  ROAD_DIRECTIONS,
  roadPartsOf,
} from "../model";
import { uploadAttachment, deleteAttachment, attachmentUrl, updateProperty } from "../api";
import { resizeImageToJpeg } from "../imageResize";
import StationInput from "./StationInput";
import IntakeSourceBox from "./IntakeSourceBox";

// 不動産登記規則上の地目区分（全23種）。実務でよく使うものを先頭に配置。
const LAND_USE_OPTIONS = [
  "宅地",
  "田",
  "畑",
  "山林",
  "原野",
  "雑種地",
  "公衆用道路",
  "学校用地",
  "鉄道用地",
  "水道用地",
  "用悪水路",
  "ため池",
  "堤",
  "井溝",
  "保安林",
  "公園",
  "牧場",
  "池沼",
  "墓地",
  "境内地",
  "運河用地",
  "塩田",
  "鉱泉地",
];

// 都市計画法上の用途地域（全13種）。
const ZONING_OPTIONS = [
  "第一種低層住居専用地域",
  "第二種低層住居専用地域",
  "田園住居地域",
  "第一種中高層住居専用地域",
  "第二種中高層住居専用地域",
  "第一種住居地域",
  "第二種住居地域",
  "準住居地域",
  "近隣商業地域",
  "商業地域",
  "準工業地域",
  "工業地域",
  "工業専用地域",
];

// 建築基準法上の防火指定区分。
const FIRE_PROTECTION_OPTIONS = ["防火地域", "準防火地域", "22条区域", "指定なし"];

function Field({ label, children }) {
  return (
    <label>
      {label}
      {children}
    </label>
  );
}

export default function PropertyForm({ initial, saving, error, onSave, onCancel }) {
  const errorRef = useRef(null);

  // 保存に失敗した際、エラーメッセージはフォーム最上部に表示されるため、
  // 保存ボタン付近（フォーム下部）を見ている状態だと気づけない。
  // エラー発生時は自動的にエラーメッセージまでスクロールして気づけるようにする。
  useEffect(() => {
    if (error && errorRef.current) {
      errorRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [error]);

  const [data, setData] = useState(() => ({
    // メール取込などで一部の項目しか無い物件でも表示できるよう、空の初期値を下敷きにする
    ...emptyProperty(),
    ...initial,
    landNumbers: landNumbersOf(initial),
    ...accessPartsOf(initial),
    ...landAreaPartsOf(initial),
    roads: roadPartsOf(initial),
    ...coverageRatioPartsOf(initial),
    buildings: buildingsOf(initial),
    annualIncome: initial?.annualIncome || "",
    dealType: initial?.dealType || "",
    contactPerson: initial?.contactPerson || "",
    route: initial?.route || "",
    purchasePrice: initial?.purchasePrice || "",
    dealTerms: initial?.dealTerms || "",
    otherNotes: initial?.otherNotes || "",
  }));

  const propertyId = initial?.id;
  const [attachments, setAttachments] = useState(initial?.attachments || []);
  const [uploading, setUploading] = useState(false);
  const [attachError, setAttachError] = useState("");
  // 添付・写真の操作でサーバー側の version が進むため、フォーム側でも最新値を保持する
  const [version, setVersion] = useState(initial?.version);
  const [photos, setPhotos] = useState(() => photosOf(initial).map((ph) => ({ id: ph.id, caption: ph.caption })));
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const photoIds = new Set(photos.map((ph) => ph.id));
  // 「その他資料」に入れたファイルのID。それ以外の（写真でない）添付は「社内用メモ」内の社内用資料として扱う
  const [otherFiles, setOtherFiles] = useState(() => (Array.isArray(initial?.otherFiles) ? initial.otherFiles : []));
  const otherIds = new Set(otherFiles);
  const memoAtts = attachments.filter((a) => !photoIds.has(a.id) && !otherIds.has(a.id));
  const otherAtts = attachments.filter((a) => !photoIds.has(a.id) && otherIds.has(a.id));

  const handleFileSelect = async (e, target = "memo") => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;
    if (!propertyId) {
      setAttachError("先に保存してから添付してください。");
      return;
    }
    setAttachError("");
    setUploading(true);
    let ver = version;
    const addedIds = [];
    try {
      for (const file of files) {
        const res = await uploadAttachment(propertyId, file);
        const list = res.property.attachments || [];
        ver = res.property.version;
        addedIds.push(list[list.length - 1].id);
        setAttachments(list);
        setVersion(ver);
      }
    } catch (err) {
      setAttachError(err.message);
    } finally {
      // 「その他資料」への追加は、どの欄のファイルかをその場で保存する
      if (target === "other" && addedIds.length > 0) {
        const next = [...otherFiles, ...addedIds];
        setOtherFiles(next);
        try {
          const saved = await updateProperty(propertyId, { otherFiles: next }, ver);
          setVersion(saved.property.version);
        } catch (err) {
          setAttachError(`その他資料の保存に失敗しました：${err.message}`);
        }
      }
      setUploading(false);
    }
  };

  const handleDeleteAttachment = async (attachmentId) => {
    if (!window.confirm("この添付ファイルを削除します。よろしいですか？")) return;
    setAttachError("");
    try {
      const res = await deleteAttachment(propertyId, attachmentId);
      setAttachments(res.property.attachments || []);
      setVersion(res.property.version);
      if (otherFiles.includes(attachmentId)) {
        const next = otherFiles.filter((x) => x !== attachmentId);
        setOtherFiles(next);
        const saved = await updateProperty(propertyId, { otherFiles: next }, res.property.version);
        setVersion(saved.property.version);
      }
    } catch (err) {
      setAttachError(err.message);
    }
  };

  // ---- 物件写真 ----
  // 追加：縮小(JPEG) → 添付としてアップロード → 写真の並び（photos）をその場で保存。
  const addPhotos = async (fileList) => {
    const files = Array.from(fileList || []).filter(
      (f) => /^image\//.test(f.type) || /\.(jpe?g|png|gif|webp)$/i.test(f.name)
    );
    if (files.length === 0) {
      setPhotoError("画像ファイル（JPEG・PNG・WebP・GIF）を選んでください。");
      return;
    }
    if (!propertyId) {
      setPhotoError("先に保存してから写真を追加してください。");
      return;
    }
    const room = MAX_PHOTOS - photos.length;
    if (room <= 0) {
      setPhotoError(`写真は最大${MAX_PHOTOS}枚までです。`);
      return;
    }
    const targets = files.slice(0, room);
    setPhotoError(files.length > room ? `写真は最大${MAX_PHOTOS}枚までのため、先頭の${room}枚だけ追加します。` : "");
    setPhotoBusy(true);
    let ver = version;
    let next = photos;
    try {
      for (const file of targets) {
        const resized = await resizeImageToJpeg(file);
        const res = await uploadAttachment(propertyId, resized);
        const list = res.property.attachments || [];
        const added = list[list.length - 1];
        ver = res.property.version;
        setAttachments(list);
        setVersion(ver);
        next = [...next, { id: added.id, caption: "" }];
        setPhotos(next);
      }
    } catch (err) {
      setPhotoError(err.message);
    } finally {
      if (next !== photos) {
        try {
          const saved = await updateProperty(propertyId, { photos: next }, ver);
          setVersion(saved.property.version);
        } catch (err) {
          setPhotoError(`写真の並びの保存に失敗しました：${err.message}`);
        }
      }
      setPhotoBusy(false);
    }
  };

  const handlePhotoSelect = (e) => {
    const files = e.target.files;
    addPhotos(files);
    e.target.value = "";
  };

  const handlePhotoDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    if (photoBusy) return;
    addPhotos(e.dataTransfer?.files);
  };

  const setPhotoCaption = (id, caption) =>
    setPhotos(photos.map((ph) => (ph.id === id ? { ...ph, caption } : ph)));

  const movePhoto = (idx, delta) => {
    const to = idx + delta;
    if (to < 0 || to >= photos.length) return;
    const next = photos.slice();
    [next[idx], next[to]] = [next[to], next[idx]];
    setPhotos(next);
  };

  const removePhoto = async (id) => {
    if (!window.confirm("この写真を削除します。よろしいですか？")) return;
    setPhotoError("");
    setPhotoBusy(true);
    try {
      const res = await deleteAttachment(propertyId, id);
      setAttachments(res.property.attachments || []);
      const next = photos.filter((ph) => ph.id !== id);
      setPhotos(next);
      const saved = await updateProperty(propertyId, { photos: next }, res.property.version);
      setVersion(saved.property.version);
    } catch (err) {
      setPhotoError(err.message);
    } finally {
      setPhotoBusy(false);
    }
  };

  const set = (key) => (e) => setData({ ...data, [key]: e.target.value });
  const unitPrices = purchaseUnitPrices(data);

  const setRoad = (key) => (e) =>
    setData({ ...data, roads: { ...data.roads, [key]: e.target.value } });

  const setLandNumber = (idx) => (e) => {
    const landNumbers = [...data.landNumbers];
    landNumbers[idx] = e.target.value;
    setData({ ...data, landNumbers });
  };
  const addLandNumber = () => setData({ ...data, landNumbers: [...data.landNumbers, ""] });
  const removeLandNumber = (idx) =>
    setData({ ...data, landNumbers: data.landNumbers.filter((_, i) => i !== idx) });

  const setBuilding = (bIdx, key) => (e) => {
    const buildings = [...data.buildings];
    buildings[bIdx] = { ...buildings[bIdx], [key]: e.target.value };
    setData({ ...data, buildings });
  };
  const addBuilding = () => setData({ ...data, buildings: [...data.buildings, emptyBuilding()] });
  const removeBuilding = (bIdx) =>
    setData({ ...data, buildings: data.buildings.filter((_, i) => i !== bIdx) });

  const setFloor = (bIdx, fIdx, key) => (e) => {
    const buildings = [...data.buildings];
    const floors = [...buildings[bIdx].floors];
    floors[fIdx] = { ...floors[fIdx], [key]: e.target.value };
    buildings[bIdx] = { ...buildings[bIdx], floors };
    setData({ ...data, buildings });
  };
  const addFloor = (bIdx) => {
    const buildings = [...data.buildings];
    buildings[bIdx] = { ...buildings[bIdx], floors: [...buildings[bIdx].floors, { name: "", area: "" }] };
    setData({ ...data, buildings });
  };
  const removeFloor = (bIdx, fIdx) => {
    const buildings = [...data.buildings];
    buildings[bIdx] = { ...buildings[bIdx], floors: buildings[bIdx].floors.filter((_, i) => i !== fIdx) };
    setData({ ...data, buildings });
  };

  const setRent = (idx, key) => (e) => {
    const rentRoll = [...data.rentRoll];
    rentRoll[idx] = { ...rentRoll[idx], [key]: e.target.value };
    setData({ ...data, rentRoll });
  };
  const addRent = () => setData({ ...data, rentRoll: [...data.rentRoll, emptyRentRow()] });
  const removeRent = (idx) =>
    setData({ ...data, rentRoll: data.rentRoll.filter((_, i) => i !== idx) });

  const units = data.units || [];
  const setUnit = (idx, key) => (e) => {
    const next = [...units];
    next[idx] = { ...next[idx], [key]: e.target.value };
    setData({ ...data, units: next });
  };
  const addUnit = () => setData({ ...data, units: [...units, emptyUnitRow()] });
  const removeUnit = (idx) => setData({ ...data, units: units.filter((_, i) => i !== idx) });

  // メール自動取込で「要確認」の物件は、保存と同時に本登録（確認済み）にするか選べる
  const wasPending = initial?.intakeStatus === "pending";
  const [confirmOnSave, setConfirmOnSave] = useState(true);

  const submit = (e) => {
    e.preventDefault();
    const landNumbers = data.landNumbers.map((s) => s.trim()).filter(Boolean);
    const access = [data.stationText, data.walkText]
      .map((s) => (s || "").trim())
      .filter(Boolean)
      .join(" ");
    // attachments / version はサーバー側が管理する値。フォームの古い値で上書きしないよう送らない
    // （添付・写真の操作は専用APIで即時反映済み）。
    // eslint-disable-next-line no-unused-vars
    const { attachments: _attachments, version: _version, ...rest } = data;
    onSave(
      {
        ...rest,
        landNumbers: landNumbers.length > 0 ? landNumbers : [""],
        access,
        photos,
        otherFiles,
        ...(wasPending ? { intakeStatus: confirmOnSave ? "confirmed" : "pending" } : {}),
      },
      version
    );
  };

  return (
    <form onSubmit={submit}>
      {error && (
        <div className="banner error" ref={errorRef}>
          {error}
        </div>
      )}

      <IntakeSourceBox property={initial} />
      {wasPending && (
        <label className="intake-confirm-toggle">
          <input type="checkbox" checked={confirmOnSave} onChange={(e) => setConfirmOnSave(e.target.checked)} />
          保存と同時に「確認済み（本登録）」にする
        </label>
      )}

      <div className="form-section">
        <h2>１．物件基本情報</h2>
        <div className="form-grid">
          <Field label="物件名">
            <input value={data.name} onChange={set("name")} required />
          </Field>
          <Field label="物件種別">
            <select value={data.propertyType} onChange={set("propertyType")}>
              {/* メール取込などで一覧にない種別（例：一棟アパート）が入っている場合もそのまま表示する */}
              {data.propertyType &&
                !["新築ビル", "中古ビル", "戸建て", "区分マンション", "新築マンション", "中古マンション", "土地"].includes(
                  data.propertyType
                ) && <option value={data.propertyType}>{data.propertyType}</option>}
              <option value="新築ビル">新築ビル</option>
              <option value="中古ビル">中古ビル</option>
              <option value="戸建て">戸建て</option>
              <option value="区分マンション">区分マンション</option>
              <option value="新築マンション">新築マンション</option>
              <option value="中古マンション">中古マンション</option>
              <option value="土地">土地</option>
            </select>
          </Field>
          <Field label="所在（地番）">
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {data.landNumbers.map((ln, i) => (
                <div key={i} style={{ display: "flex", gap: 6 }}>
                  <input
                    value={ln}
                    onChange={setLandNumber(i)}
                    placeholder="例：3066番17"
                    style={{ flex: 1 }}
                  />
                  {data.landNumbers.length > 1 && (
                    <button type="button" className="btn danger" onClick={() => removeLandNumber(i)}>
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              ))}
              <button
                type="button"
                className="btn secondary"
                style={{ alignSelf: "flex-start" }}
                onClick={addLandNumber}
              >
                <Plus size={14} /> 地番を追加
              </button>
            </div>
          </Field>
          <Field label="住居表示">
            <input value={data.residentialAddress} onChange={set("residentialAddress")} />
          </Field>
          <Field label="地図の座標（任意）">
            <input
              value={data.mapCoords || ""}
              onChange={set("mapCoords")}
              placeholder="例：35.7468, 139.8613（空欄なら住居表示から自動で位置を算出）"
            />
          </Field>
          <Field label="交通">
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <StationInput
                value={data.stationText}
                onChange={(v) => setData({ ...data, stationText: v })}
                placeholder="駅名で検索（例：緑が丘）"
              />
              <input
                value={data.walkText}
                onChange={set("walkText")}
                placeholder="例：徒歩約1分"
              />
              <div style={{ fontSize: 11, color: "var(--muted)" }}>
                駅データ提供：
                <a href="https://express.heartrails.com/" target="_blank" rel="noreferrer">
                  HeartRails Express
                </a>
              </div>
            </div>
          </Field>
          <Field label="地目／土地権利">
            <div style={{ display: "flex", gap: 6 }}>
              <select value={data.landUse} onChange={set("landUse")} style={{ flex: 1 }}>
                {!LAND_USE_OPTIONS.includes(data.landUse) && data.landUse && (
                  <option value={data.landUse}>{data.landUse}</option>
                )}
                {LAND_USE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
              <input
                value={data.landRight}
                onChange={set("landRight")}
                placeholder="土地権利（例：所有権）"
                style={{ flex: 1 }}
              />
            </div>
          </Field>
          <Field label="地積（公簿）">
            <input
              value={data.landAreaPublic}
              onChange={set("landAreaPublic")}
              placeholder="例：134.11㎡（40.57坪）"
            />
          </Field>
          <Field label="地積（実測）">
            <input
              value={data.landAreaSurveyed}
              onChange={set("landAreaSurveyed")}
              placeholder="例：135.20㎡（40.90坪）"
            />
          </Field>
          {ROAD_DIRECTIONS.map(({ key, label }) => (
            <Field key={key} label={`道路（${label}）`}>
              <input value={data.roads[key]} onChange={setRoad(key)} placeholder="例：公道 幅員6.0m" />
            </Field>
          ))}
          <Field label="用途地域">
            <select value={data.zoning} onChange={set("zoning")}>
              <option value="">未選択</option>
              {!ZONING_OPTIONS.includes(data.zoning) && data.zoning && (
                <option value={data.zoning}>{data.zoning}</option>
              )}
              {ZONING_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </Field>
          <Field label="建蔽率">
            <input value={data.buildingCoverage} onChange={set("buildingCoverage")} placeholder="例：80％" />
          </Field>
          <Field label="容積率">
            <input value={data.floorAreaRatio} onChange={set("floorAreaRatio")} placeholder="例：300％" />
          </Field>
          <Field label="防火指定">
            <select value={data.fireProtection} onChange={set("fireProtection")}>
              <option value="">未選択</option>
              {!FIRE_PROTECTION_OPTIONS.includes(data.fireProtection) && data.fireProtection && (
                <option value={data.fireProtection}>{data.fireProtection}</option>
              )}
              {FIRE_PROTECTION_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </div>

      <div className="form-section">
        <h2>２．建物概要</h2>
        {data.buildings.map((b, bIdx) => (
          <div
            key={bIdx}
            style={{
              borderBottom: bIdx < data.buildings.length - 1 ? "2px solid var(--border)" : "none",
            }}
          >
            {data.buildings.length > 1 && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "10px 14px 0",
                }}
              >
                <div style={{ fontWeight: "bold", color: "var(--navy)", fontSize: 13 }}>
                  建物{bIdx + 1}
                </div>
                <button type="button" className="btn danger" onClick={() => removeBuilding(bIdx)}>
                  <Trash2 size={14} /> この建物を削除
                </button>
              </div>
            )}
            <div className="form-grid">
              <Field label="家屋番号">
                <input value={b.houseNumber} onChange={setBuilding(bIdx, "houseNumber")} />
              </Field>
              <Field label="構造">
                <input value={b.structure} onChange={setBuilding(bIdx, "structure")} />
              </Field>
              <Field label="用途">
                <input value={b.buildingUse} onChange={setBuilding(bIdx, "buildingUse")} />
              </Field>
              <Field label="延床面積">
                <input value={b.totalFloorArea} onChange={setBuilding(bIdx, "totalFloorArea")} />
              </Field>
              <Field label="築年月">
                <input value={b.builtDate} onChange={setBuilding(bIdx, "builtDate")} />
              </Field>
              <Field label="建築確認／検査済証">
                <input value={b.permitNumbers} onChange={setBuilding(bIdx, "permitNumbers")} />
              </Field>
            </div>
            <div style={{ padding: "0 14px 14px" }}>
              <table className="rentroll-table">
                <thead>
                  <tr><th style={{ width: "40%" }}>階</th><th>面積</th><th style={{ width: 40 }}></th></tr>
                </thead>
                <tbody>
                  {b.floors.map((f, fIdx) => (
                    <tr key={fIdx}>
                      <td><input value={f.name} onChange={setFloor(bIdx, fIdx, "name")} placeholder="1F" /></td>
                      <td><input value={f.area} onChange={setFloor(bIdx, fIdx, "area")} placeholder="90.98㎡" /></td>
                      <td>
                        <button type="button" className="btn danger" onClick={() => removeFloor(bIdx, fIdx)}>
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <button
                type="button"
                className="btn secondary"
                style={{ marginTop: 8 }}
                onClick={() => addFloor(bIdx)}
              >
                <Plus size={14} /> 階を追加
              </button>
            </div>
          </div>
        ))}
        <div style={{ padding: 14 }}>
          <button type="button" className="btn secondary" onClick={addBuilding}>
            <Plus size={14} /> 建物を追加
          </button>
        </div>
      </div>

      <div className="form-section">
        <h2>３．価格・収益</h2>
        <div className="form-grid">
          <Field label="価格">
            <input value={data.price} onChange={set("price")} placeholder="例：金565,000,000円（税込）" />
          </Field>
          <Field label="年間収益">
            <input value={data.annualIncome} onChange={set("annualIncome")} placeholder="例：金30,000,000円" />
          </Field>
          <Field label="現況">
            <input value={data.status} onChange={set("status")} />
          </Field>
          <Field label="引渡">
            <input value={data.handover} onChange={set("handover")} />
          </Field>
          <Field label="取引形態">
            <input value={data.dealType} onChange={set("dealType")} placeholder="例：専属" />
          </Field>
          <Field label="担当者">
            <input value={data.contactPerson} onChange={set("contactPerson")} placeholder="例：鈴木" />
          </Field>
        </div>
        <div className="form-grid wide">
          <Field label="備考">
            <textarea value={data.notes} onChange={set("notes")} />
          </Field>
        </div>
      </div>

      <div className="form-section">
        <h2>４．想定レントロール</h2>
        <div style={{ padding: 14, overflowX: "auto" }}>
          <table className="rentroll-table">
            <thead>
              <tr>
                <th>部屋No</th><th>用途</th><th>契約面積(㎡)</th><th>契約面積(坪)</th>
                <th>賃料(税抜)</th><th>共益費(税抜)</th><th>保証金</th><th>現況/備考</th><th></th>
              </tr>
            </thead>
            <tbody>
              {data.rentRoll.map((r, i) => (
                <tr key={i}>
                  <td><input value={r.room} onChange={setRent(i, "room")} /></td>
                  <td><input value={r.use} onChange={setRent(i, "use")} /></td>
                  <td><input value={r.areaM2} onChange={setRent(i, "areaM2")} /></td>
                  <td><input value={r.areaTsubo} onChange={setRent(i, "areaTsubo")} /></td>
                  <td><input value={r.rent} onChange={setRent(i, "rent")} /></td>
                  <td><input value={r.cam} onChange={setRent(i, "cam")} /></td>
                  <td><input value={r.deposit} onChange={setRent(i, "deposit")} /></td>
                  <td><input value={r.status} onChange={setRent(i, "status")} /></td>
                  <td>
                    <button type="button" className="btn danger" onClick={() => removeRent(i)}>
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button type="button" className="btn secondary" style={{ marginTop: 8 }} onClick={addRent}>
            <Plus size={14} /> 区画を追加
          </button>
        </div>
      </div>

      <div className="form-section">
        <h2>
          住戸別価格表（分譲マンション向け）
          <span style={{ fontWeight: "normal", fontSize: 12, marginLeft: 8 }}>
            入力すると概要書の最終ページに価格表が付きます。不要なら空のままで構いません
          </span>
        </h2>
        <div style={{ padding: 14, overflowX: "auto" }}>
          <table className="rentroll-table">
            <thead>
              <tr>
                <th>階</th><th>号室</th><th>タイプ</th><th>間取り</th><th>専有面積</th><th>価格</th><th>管理費等(月額)</th><th></th>
              </tr>
            </thead>
            <tbody>
              {units.map((u, i) => (
                <tr key={i}>
                  <td><input value={u.floor} onChange={setUnit(i, "floor")} /></td>
                  <td><input value={u.room} onChange={setUnit(i, "room")} /></td>
                  <td><input value={u.type} onChange={setUnit(i, "type")} /></td>
                  <td><input value={u.layout} onChange={setUnit(i, "layout")} /></td>
                  <td><input value={u.area} onChange={setUnit(i, "area")} /></td>
                  <td><input value={u.price} onChange={setUnit(i, "price")} placeholder="例：19,690万円" /></td>
                  <td><input value={u.fee} onChange={setUnit(i, "fee")} placeholder="例：46,720円" /></td>
                  <td>
                    <button type="button" className="btn danger" onClick={() => removeUnit(i)}>
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button type="button" className="btn secondary" style={{ marginTop: 8 }} onClick={addUnit}>
            <Plus size={14} /> 住戸を追加
          </button>
        </div>
      </div>

      <div className="form-section internal-only">
        <h2>
          ５．社内用メモ
          <span style={{ fontWeight: "normal", fontSize: 12, marginLeft: 8 }}>
            （印刷・PDF出力には反映されません）
          </span>
        </h2>
        <div className="form-grid">
          <Field label="ルート">
            <input value={data.route} onChange={set("route")} placeholder="例：元付け仲介会社経由" />
          </Field>
          <Field label="仕入れ値">
            <input value={data.purchasePrice} onChange={set("purchasePrice")} placeholder="例：金500,000,000円" />
          </Field>
          <Field label="坪単価（自動計算）">
            <input
              value={unitPrices.perTsubo ? manYen(unitPrices.perTsubo) : ""}
              readOnly
              className="computed"
              placeholder={unitPrices.yen ? "土地面積を入れると計算します" : "仕入れ値を入れると計算します"}
            />
          </Field>
          <Field label="一種単価（自動計算）">
            <input
              value={unitPrices.isshu ? manYen(unitPrices.isshu) : ""}
              readOnly
              className="computed"
              placeholder={
                !unitPrices.yen
                  ? "仕入れ値を入れると計算します"
                  : !unitPrices.tsubo
                    ? "土地面積を入れると計算します"
                    : "容積率を入れると計算します"
              }
            />
          </Field>
        </div>
        <div className="computed-note">
          坪単価＝仕入れ値÷土地坪数、一種単価＝仕入れ値÷（土地坪数×容積率）。土地面積は実測を優先し、無ければ公簿で計算します。
        </div>
        <div className="form-grid wide" style={{ paddingTop: 0 }}>
          <Field label="取引条件">
            <textarea value={data.dealTerms} onChange={set("dealTerms")} />
          </Field>
          <Field label="その他備考">
            <textarea value={data.otherNotes} onChange={set("otherNotes")} />
          </Field>
        </div>
        <div style={{ borderTop: "1px solid var(--border, #d9dee7)", margin: "0 14px" }} />
        <div style={{ padding: "12px 14px 0", fontWeight: 600, fontSize: 13 }}>
          社内用資料（PDF・画像）
        </div>
        <div style={{ padding: 14 }}>
          {!propertyId && (
            <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 8 }}>
              ※ 資料は物件を保存した後に追加できます。
            </div>
          )}
          {attachError && <div className="banner error">{attachError}</div>}
          {memoAtts.length > 0 && (
            <ul
              style={{
                listStyle: "none",
                padding: 0,
                margin: "0 0 12px",
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              {memoAtts.map((a) => (
                <li key={a.id} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                  <a href={attachmentUrl(propertyId, a.id)} target="_blank" rel="noreferrer">
                    {a.originalName}
                  </a>
                  <span style={{ color: "var(--muted)", fontSize: 12 }}>
                    （{Math.max(1, Math.round((a.size || 0) / 1024))}KB）
                  </span>
                  <button
                    type="button"
                    className="btn danger"
                    onClick={() => handleDeleteAttachment(a.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <label
            className="btn secondary"
            style={{
              display: "inline-flex",
              cursor: propertyId && !uploading ? "pointer" : "not-allowed",
              opacity: propertyId && !uploading ? 1 : 0.5,
            }}
          >
            <Plus size={14} /> {uploading ? "アップロード中..." : "ファイルを追加"}
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.gif,.webp"
              multiple
              disabled={!propertyId || uploading}
              onChange={(e) => handleFileSelect(e, "memo")}
              style={{ display: "none" }}
            />
          </label>
        </div>
      </div>

      <div className="form-section">
        <h2>６．物件写真（概要書・PDFに掲載）</h2>
        <div style={{ padding: 14 }}>
          {!propertyId && (
            <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 8 }}>
              ※ 写真は物件を保存した後に追加できます。
            </div>
          )}
          {photoError && <div className="banner error">{photoError}</div>}
          {photos.length > 0 && (
            <div className="photo-edit-grid">
              {photos.map((ph, idx) => (
                <div key={ph.id} className="photo-edit-card">
                  <img src={attachmentUrl(propertyId, ph.id)} alt={ph.caption || `写真${idx + 1}`} />
                  <input
                    type="text"
                    value={ph.caption}
                    placeholder="キャプション（例：外観、リビング）"
                    maxLength={60}
                    onChange={(e) => setPhotoCaption(ph.id, e.target.value)}
                  />
                  <div className="photo-edit-actions">
                    <span className="photo-edit-no">{idx + 1}</span>
                    <button
                      type="button"
                      className="btn secondary"
                      title="前へ"
                      disabled={idx === 0 || photoBusy}
                      onClick={() => movePhoto(idx, -1)}
                    >
                      <ChevronLeft size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn secondary"
                      title="後ろへ"
                      disabled={idx === photos.length - 1 || photoBusy}
                      onClick={() => movePhoto(idx, 1)}
                    >
                      <ChevronRight size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn danger"
                      title="削除"
                      disabled={photoBusy}
                      onClick={() => removePhoto(ph.id)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <label
            className={"photo-drop" + (dragOver ? " over" : "")}
            style={{
              cursor: propertyId && !photoBusy ? "pointer" : "not-allowed",
              opacity: propertyId ? 1 : 0.5,
            }}
            onDragOver={(e) => {
              e.preventDefault();
              if (propertyId && !photoBusy) setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handlePhotoDrop}
          >
            <Plus size={14} />{" "}
            {photoBusy
              ? "処理中..."
              : `写真を選択、またはここにドラッグ＆ドロップ（${photos.length}/${MAX_PHOTOS}枚）`}
            <input
              type="file"
              accept="image/*"
              multiple
              disabled={!propertyId || photoBusy}
              onChange={handlePhotoSelect}
              style={{ display: "none" }}
            />
          </label>
          <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 6 }}>
            ※ 長辺1600pxに自動で縮小してから保存します。追加・削除は即時に保存され、並び順とキャプションは「保存する」で確定します。
          </div>
        </div>
      </div>

      <div className="form-section">
        <h2>
          ７．その他資料（PDF・画像）
          <span style={{ fontWeight: "normal", fontSize: 12, marginLeft: 8 }}>
            （概要書・PDFには反映されません）
          </span>
        </h2>
        <div style={{ padding: 14 }}>
          {!propertyId && (
            <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 8 }}>
              ※ その他資料は物件を保存した後に追加できます。
            </div>
          )}
          {attachError && <div className="banner error">{attachError}</div>}
          {otherAtts.length > 0 && (
            <ul
              style={{
                listStyle: "none",
                padding: 0,
                margin: "0 0 12px",
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              {otherAtts.map((a) => (
                <li key={a.id} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                  <a href={attachmentUrl(propertyId, a.id)} target="_blank" rel="noreferrer">
                    {a.originalName}
                  </a>
                  <span style={{ color: "var(--muted)", fontSize: 12 }}>
                    （{Math.max(1, Math.round((a.size || 0) / 1024))}KB）
                  </span>
                  <button
                    type="button"
                    className="btn danger"
                    onClick={() => handleDeleteAttachment(a.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <label
            className="btn secondary"
            style={{
              display: "inline-flex",
              cursor: propertyId && !uploading ? "pointer" : "not-allowed",
              opacity: propertyId && !uploading ? 1 : 0.5,
            }}
          >
            <Plus size={14} /> {uploading ? "アップロード中..." : "ファイルを追加"}
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.gif,.webp"
              multiple
              disabled={!propertyId || uploading}
              onChange={(e) => handleFileSelect(e, "other")}
              style={{ display: "none" }}
            />
          </label>
        </div>
      </div>

      <div className="form-actions">
        <button type="submit" className="btn" disabled={saving}>
          <Save size={16} /> {saving ? "保存中..." : "保存する"}
        </button>
        <button type="button" className="btn secondary" onClick={onCancel}>
          <ArrowLeft size={16} /> 一覧に戻る
        </button>
      </div>
    </form>
  );
}
