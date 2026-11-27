"use client";

import { useState } from "react";
import { useClientReady } from "../../../lib/use-client-ready";
import { formatDate } from "../../../lib/format";
import { useUi } from "../../ui-language";
import { RecordRow } from "../_components/ui";

const types = { report: "Report", prescription: "Prescription", allergy: "Allergy", "visit-note": "Visit note" } as const;

export default function RecordBrowser({ records, visits }: {
  records: { id: string; title: string; type: keyof typeof types; status: "pending" | "available"; encounterId: string; date: string }[];
  visits: { id: string; reason: string; date: string }[];
}) {
  const ready = useClientReady();
  const { locale, t } = useUi();
  const [visit, setVisit] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const matches = records.filter((record) => (!visit || record.encounterId === visit) && (!type || record.type === type)
    && (!status || record.status === status));

  return <section className="card" aria-labelledby="browse-records">
    <h2 id="browse-records">{t("Browse records")}</h2>
    <div className="record-filters">
      <label>{t("Visit")}<select disabled={!ready} value={visit} onChange={(event) => setVisit(event.target.value)}>
        <option value="">{t("All visits")}</option>
        {visits.map(({ id, reason, date }) => <option value={id} key={id}>{reason} · {formatDate(new Date(date), locale)}</option>)}
      </select></label>
      <label>{t("Record type")}<select disabled={!ready} value={type} onChange={(event) => setType(event.target.value)}>
        <option value="">{t("All record types")}</option>
        {Object.entries(types).map(([value, label]) => <option value={value} key={value}>{t(label)}</option>)}
      </select></label>
      <label>{t("Status")}<select disabled={!ready} value={status} onChange={(event) => setStatus(event.target.value)}>
        <option value="">{t("All statuses")}</option>
        <option value="available">{t("Available")}</option><option value="pending">{t("Pending")}</option>
      </select></label>
    </div>
    <p role="status" className="hint">{matches.length ? `${matches.length} ${t("matching records")}` : t("No matching records.")}</p>
    <ul className="record-list" role="list">{matches.map((record) => <li key={record.id}>
      <RecordRow href={`/documents/${record.id}`} title={record.title} meta={<>
        <span>{t(types[record.type])}</span>
        <time dateTime={record.date}>{formatDate(new Date(record.date), locale)}</time>
        <span className={record.status === "pending" ? "status-pending" : "chip chip--success"}>{t(record.status === "pending" ? "Pending" : "Available")}</span>
      </>} />
    </li>)}</ul>
  </section>;
}
