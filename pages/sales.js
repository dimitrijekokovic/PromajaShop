import { useCallback, useEffect, useRef, useState } from "react";
import Layout from "@/components/Layout";
import Link from "next/link";
import { clipboardText, money, oneOffCost } from "@/lib/sales.mjs";
import styles from "@/styles/sales.module.css";

const rsd = value => value === null ? "Nedostaje nabavna cena" : new Intl.NumberFormat("sr-RS", { maximumFractionDigits: 2 }).format(value) + " RSD";
const totalProfit = records => records.some(record => record.profit === null) ? null : money(records.reduce((sum, record) => sum + record.profit, 0));
const showDate = value => value ? value.split("-").reverse().join(".") + "." : "Nedostaje datum";

async function checkResponse(response) {
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.message || body.error || "Zahtev nije uspeo. Pokušaj ponovo.");
  }
  return response;
}

function saveFile(blob, name) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = name;
  document.body.appendChild(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function pageOf(items, requestedPage, pageSize) {
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.min(requestedPage, pages);
  const start = (page - 1) * pageSize;
  return { items: items.slice(start, start + pageSize), page, pages,
    start: items.length ? start + 1 : 0, end: Math.min(start + pageSize, items.length) };
}

function Pagination({ view, total, size, setSize, setPage, busy, label }) {
  if (!total) return null;
  return <nav className={styles.pagination} aria-label={label}>
    <span>{view.start}–{view.end} od {total}</span>
    <div className={styles.pageControls}>
      <label>Po strani <select value={size} disabled={busy} onChange={event => { setSize(Number(event.target.value)); setPage(1); }}>
        {[5, 10, 20].map(value => <option key={value} value={value}>{value}</option>)}
      </select></label>
      <button disabled={busy || view.page === 1} onClick={() => setPage(view.page - 1)}>Prethodna</button>
      <span>Strana {view.page} od {view.pages}</span>
      <button disabled={busy || view.page === view.pages} onClick={() => setPage(view.page + 1)}>Sledeća</button>
    </div>
  </nav>;
}

export default function Sales() {
  const [data, setData] = useState(null);
  const [month, setMonth] = useState("");
  const [candidates, setCandidates] = useState([]);
  const [selected, setSelected] = useState([]);
  const [pendingIds, setPendingIds] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [manualCopy, setManualCopy] = useState("");
  const [activeTab, setActiveTab] = useState("prepare");
  const [search, setSearch] = useState("");
  const [candidatePage, setCandidatePage] = useState(1);
  const [candidateSize, setCandidateSize] = useState(5);
  const [pendingPage, setPendingPage] = useState(1);
  const [pendingSize, setPendingSize] = useState(10);
  const [dailyPage, setDailyPage] = useState(1);
  const [dailySize, setDailySize] = useState(10);
  const [historyPage, setHistoryPage] = useState(1);
  const [historySize, setHistorySize] = useState(10);
  const catalogFile = useRef(null);
  const appendFile = useRef(null);
  const linkedPricesFile = useRef(null);

  const load = useCallback(async ({ resetDrafts = false } = {}) => {
    const response = await checkResponse(await fetch(`/api/sales${month ? `?month=${month}` : ""}`));
    const result = await response.json();
    setData(result);
    setCandidates(previous => result.candidates.map(order => {
      const draft = previous.find(item => item.id === order.id);
      if (!draft) return order;
      return { ...order, date: draft._dateEdited ? draft.date : order.date, _dateEdited: draft._dateEdited,
        products: order.products.map((product, index) => {
        const old = draft.products[index];
        return old?._edited && (old.oneOff || !resetDrafts) && old.productKey === product.productKey && old.originalName === product.originalName &&
          old.price === product.price && old.quantity === product.quantity
          ? { ...product, name: old.name, cost: old.cost, oneOff: old.oneOff,
            manualMode: old.manualMode, manualValue: old.manualValue, _edited: true } : product;
      }) };
    }));
    setSelected(ids => ids.filter(id => result.candidates.some(order => order.id === id)));
    setPendingIds(ids => ids.filter(id => result.pending.some(record => record._id === id)));
    return result;
  }, [month]);

  useEffect(() => {
    let active = true;
    async function start() {
      setBusy(true);
      try { if (active) await load(); } catch (e) { if (active) setError(e.message); }
      finally { if (active) setBusy(false); }
    }
    start();
    return () => { active = false; };
  }, [load]);

  async function run(action) {
    setBusy(true); setError(""); setMessage(""); setManualCopy("");
    try { await action(); } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  async function post(body) {
    return checkResponse(await fetch("/api/sales", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    }));
  }

  function toggle(id, ids, setter) {
    setter(ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id].slice(0, 100));
  }

  function updateCandidate(id, update) {
    setCandidates(items => items.map(item => item.id === id ? update(item) : item));
  }

  function updateProduct(id, index, field, value) {
    updateCandidate(id, item => ({ ...item, products: item.products.map((product, i) => {
      if (i !== index) return product;
      if (field === "name") {
        if (value === "__one_off__") return { ...product, name: product.originalName, oneOff: true,
          cost: "", manualMode: "cost", manualValue: "", _edited: true };
        return { ...product, name: value, oneOff: false, manualMode: undefined, manualValue: undefined,
          cost: data.catalog.find(entry => entry.name === value)?.cost ?? "", _edited: true };
      }
      if (field === "manualValue") return { ...product, manualValue: value,
        cost: oneOffCost(product.price, product.manualMode, value), _edited: true };
      if (field === "manualMode") return { ...product, manualMode: value,
        manualValue: product.cost === "" ? "" : value === "profit" ? money(product.price - product.cost) : product.cost,
        _edited: true };
      return { ...product, [field]: value, _edited: true };
    }) }));
  }

  const ready = order => order.date && order.products.length && order.products.every(product =>
    product.name && product.cost !== "" && Number.isFinite(Number(product.cost)) && Number(product.cost) >= 0);
  const pending = data?.pending.filter(record => pendingIds.includes(record._id)) || [];
  const rows = pending.flatMap(record => record.rows);
  const totals = (data?.daily || []).reduce((total, day) => ({ orders: total.orders + day.orders,
    quantity: total.quantity + day.quantity, revenue: money(total.revenue + day.revenue),
    profit: total.profit === null || day.profit === null ? null : money(total.profit + day.profit) }), { orders: 0, quantity: 0, revenue: 0, profit: 0 });
  const query = search.trim().toLocaleLowerCase("sr");
  const filteredCandidates = candidates.filter(order => !query ||
    [order.id, order.shipmentId, showDate(order.date), ...order.products.map(product => product.originalName)]
      .join(" ").toLocaleLowerCase("sr").includes(query));
  const candidateView = pageOf(filteredCandidates, candidatePage, candidateSize);
  const pendingView = pageOf(data?.pending || [], pendingPage, pendingSize);
  const dailyView = pageOf(data?.daily || [], dailyPage, dailySize);
  const historyView = pageOf(data?.history || [], historyPage, historySize);
  const tabs = [{ id: "prepare", label: "1. Priprema", count: candidates.length },
    { id: "transfer", label: "2. Prenos u Excel", count: data?.pending.length || 0 },
    { id: "overview", label: "Pregled prodaje" }, { id: "help", label: "Uputstvo" }];

  function selectVisible(ids, setter, visibleIds) {
    setter([...new Set([...ids, ...visibleIds])].slice(0, 100));
  }

  function changeTab(tab) {
    setActiveTab(tab);
    setManualCopy("");
  }

  function tabKey(event, index) {
    let next;
    if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
    if (event.key === "ArrowLeft") next = (index + tabs.length - 1) % tabs.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = tabs.length - 1;
    if (next === undefined) return;
    event.preventDefault(); changeTab(tabs[next].id);
    document.getElementById(`sales-tab-${tabs[next].id}`).focus();
  }

  async function prepare() {
    const orders = candidates.filter(order => selected.includes(order.id));
    await post({ action: "prepare", orders: orders.map(order => ({ id: order.id, date: order.date,
      products: order.products.map(product => ({ name: product.name, oneOff: product.oneOff === true,
        cost: product.cost === "" ? null : Number(product.cost) })) })) });
    const result = await load();
    setPendingIds(result.pending.filter(record => selected.includes(record._id)).map(record => record._id));
    setActiveTab("transfer"); setPendingPage(1);
    setMessage("Pripremljeno. Kopiraj izabrane stavke u Excel, pa potvrdi upis.");
    window.scrollTo({ top: 0 });
  }

  async function download(ids = pendingIds) {
    const response = await post({ action: "download", ids });
    saveFile(await response.blob(), "Promaja-prodaja-prenos.xlsx");
    setMessage("Fajl sa izabranim stavkama je preuzet. Prenos u online evidenciju potvrdi tek posle upisa.");
  }

  async function upload(file, action) {
    if (!file) return;
    const form = new FormData();
    form.append("workbook", file); form.append("action", action);
    form.append("ids", JSON.stringify(pendingIds));
    const response = await checkResponse(await fetch("/api/sales/workbook", { method: "POST", body: form }));
    if (action === "catalog") {
      const body = await response.json();
      // A deliberate catalog refresh should replace draft cost suggestions.
      await load({ resetDrafts: true }); setMessage(body.message);
    } else {
      saveFile(await response.blob(), "Promaja-evidencija-dopunjena.xlsx");
      await load({ resetDrafts: true });
      setMessage(action === "link_costs" ? `Obrađeno ${response.headers.get("X-Sales-Linked")} redova: cene iz kataloga povezane, jednokratne cene sačuvane. Nove prodaje nisu dodate. Sačuvaj preuzet fajl u svojoj online evidenciji.` :
        `Dopunjen fajl: ${response.headers.get("X-Sales-Added")} novih stavki; ` +
        `${response.headers.get("X-Sales-Skipped")} već upisanih preskočeno. ` +
        "Sačuvaj dopunjen fajl na OneDrive/SharePoint kao glavnu evidenciju, pa potvrdi upis.");
    }
  }

  async function copy() {
    const text = clipboardText(rows);
    try {
      await navigator.clipboard.writeText(text);
      setMessage("Kopirano. U Excel Online izaberi ćeliju A prvog praznog reda u Prodaja i nalepi (Ctrl+V). Proveri datume i iznose, pa potvrdi upis ovde.");
    } catch {
      setManualCopy(text);
      setMessage("Pregledač nije dozvolio automatsko kopiranje. Kopiraj označen tekst ispod pomoću Ctrl+C.");
    }
  }

  async function confirm() {
    if (!window.confirm(`Potvrđuješ da je ${pendingIds.length} porudžbina upisano u tvoju online Excel evidenciju?`)) return;
    await post({ action: "confirm", ids: pendingIds }); await load();
    setMessage("Upis je potvrđen. Porudžbine su sačuvane u istoriji i mesečnom pregledu.");
  }

  async function discard() {
    if (!window.confirm("Poništi pripremu samo ako ove stavke još nisu upisane u Excel. Cene možeš ponovo pripremiti. Nastavi?")) return;
    await post({ action: "discard", ids: pendingIds }); await load();
    setMessage("Priprema je poništena. Ponovo izaberi porudžbine u koraku 1.");
  }

  return <Layout>
    <div className={styles.page}>
      <div className={styles.header}>
        <div><h1>Prodaja / Excel</h1><p>Isporučene porudžbine → tvoja evidencija prodaje</p></div>
        <div className={styles.actions}>
          <Link href="/orders">Narudžbine / Bex statusi</Link>
          <button disabled={busy} onClick={() => run(load)}>Osveži pregled</button>
        </div>
      </div>
      <div className={styles.tabs} role="tablist" aria-label="Evidencija prodaje">
        {tabs.map((tab, index) => <button key={tab.id} id={`sales-tab-${tab.id}`} role="tab"
          aria-selected={activeTab === tab.id} aria-controls={`sales-panel-${tab.id}`}
          tabIndex={activeTab === tab.id ? 0 : -1} className={activeTab === tab.id ? styles.activeTab : ""}
          onClick={() => changeTab(tab.id)} onKeyDown={event => tabKey(event, index)}>
          {tab.label}{tab.count !== undefined && <span>{tab.count}</span>}
        </button>)}
      </div>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {message && <p role="status" className={styles.success}>{message}</p>}
      {!data && !error && <p>Učitavam evidenciju…</p>}
      {data && <>
        {activeTab === "prepare" && <section className={styles.panel} id="sales-panel-prepare" role="tabpanel" aria-labelledby="sales-tab-prepare">
          <div className={styles.header}>
            <div><h2>Pripremi isporučene porudžbine</h2>
              <p>Klikni porudžbinu da proveriš datum, proizvode i nabavne cene.</p></div>
            <button disabled={busy} onClick={() => catalogFile.current.click()}>Učitaj cene iz Excela</button>
            <input ref={catalogFile} hidden type="file" accept=".xlsx" aria-label="Excel sa proizvodima i cenama"
              onChange={event => { const file = event.target.files[0]; event.target.value = ""; run(() => upload(file, "catalog")); }} />
          </div>
          <p className={styles.caption}>Nabavna cena u Excelu povezana je sa karticom Proizvodi. Za iste cene u admin panelu učitaj najnoviji fajl. Izmena nabavne cene menja i stare profite; prodajna ostaje iz porudžbine.</p>
          <div className={styles.searchRow}>
            <input type="search" aria-label="Pretraži porudžbine" placeholder="Proizvod, Bex broj, datum ili ID porudžbine…"
              value={search} onChange={event => { setSearch(event.target.value); setCandidatePage(1); }} />
            <span>Izabrano {selected.length}/100, na svim stranama</span>
          </div>
          <div className={styles.actions}>
            <button disabled={busy || !candidateView.items.some(ready) || selected.length === 100}
              onClick={() => selectVisible(selected, setSelected, candidateView.items.filter(ready).map(item => item.id))}>Izaberi spremne na strani</button>
            <button disabled={busy || !selected.length} onClick={() => setSelected([])}>Poništi izbor</button>
            <button className={styles.primary} disabled={busy || !selected.length || selected.length > 100 ||
              candidates.some(item => selected.includes(item.id) && !ready(item))} onClick={() => run(prepare)}>
              Pripremi za Excel ({selected.length})</button>
          </div>
          <Pagination view={candidateView} total={filteredCandidates.length} size={candidateSize} setSize={setCandidateSize}
            setPage={setCandidatePage} busy={busy} label="Straničenje porudžbina" />
          {!candidates.length && <p className={styles.empty}>Nema novih isporučenih porudžbina za evidenciju.</p>}
          {!!candidates.length && !filteredCandidates.length && <p className={styles.empty}>Nema porudžbina koje odgovaraju pretrazi.</p>}
          {candidateView.items.map(order => <details className={styles.order} key={order.id}>
            <summary className={styles.orderSummary}>
              <input type="checkbox" aria-label={`Izaberi porudžbinu ${order.id.slice(-8)}`}
                disabled={busy || (!selected.includes(order.id) && selected.length === 100)} checked={selected.includes(order.id)}
                onClick={event => event.stopPropagation()} onChange={() => toggle(order.id, selected, setSelected)} />
              <span className={styles.orderIdentity}><strong>#{order.id.slice(-8)}</strong><small>{showDate(order.date)}{order.shipmentId && ` · Bex ${order.shipmentId}`}</small></span>
              <span className={styles.orderProducts}>{order.products.map(product => `${product.originalName} ×${product.quantity}`).join(", ")}</span>
              <span className={styles.orderAmount}>{rsd(order.products.reduce((sum, product) => sum + product.price * product.quantity, 0))}
                {!ready(order) && <small className={styles.needsReview}>Treba dopuniti</small>}</span>
              <span className={styles.expandIcon} aria-hidden="true">⌄</span>
            </summary>
            <div className={styles.orderBody}>
              <div className={styles.orderHeader}><span className={order.codPaid ? styles.paid : styles.waiting}>{order.codPaid ? "Bex isplata potvrđena" : "Isporučeno · isplata nije potvrđena"}</span></div>
            <label className={styles.date}>Datum isporuke
              <input type="date" disabled={busy} value={order.date} onChange={event => updateCandidate(order.id, item => ({ ...item, date: event.target.value, _dateEdited: true }))} />
              {!order.date && <small>Izaberi datum sa Bex isporuke; ne datum poručivanja.</small>}
            </label>
            <div className={styles.tableWrap}><table><thead><tr><th>Proizvod u porudžbini</th><th>Proizvod u Excelu</th><th>Kom.</th><th>Nabavna / kom.</th><th>Prodata / kom.</th><th>Profit od robe</th></tr></thead>
              <tbody>{order.products.map((product, index) => <tr key={index}>
                <td>{product.originalName}</td>
                <td><select aria-label={`Excel proizvod za ${product.originalName}`} disabled={busy} value={product.oneOff ? "__one_off__" : product.name}
                  onChange={event => updateProduct(order.id, index, "name", event.target.value)}>
                  <option value="">Poveži sa Excel proizvodom…</option>
                  <option value="__one_off__">Jednokratni proizvod — ručni unos</option>
                  {data.catalog.map(item => <option key={item.name}>{item.name}</option>)}</select>
                  {!product.name && <small>Nema ga u cenovniku? Izaberi jednokratni proizvod.</small>}
                  {product.oneOff && <small>Naziv iz porudžbine; ne dodaje se u Proizvodi.</small>}</td>
                <td>{product.quantity}</td>
                <td>{product.oneOff ? <div className={styles.manualPrice}>
                  <select aria-label={`Način unosa za ${product.originalName}`} disabled={busy} value={product.manualMode || "cost"}
                    onChange={event => updateProduct(order.id, index, "manualMode", event.target.value)}>
                    <option value="cost">Nabavna / kom.</option><option value="profit">Zarada / kom.</option>
                  </select>
                  <input aria-label={`Ručni iznos za ${product.originalName}`} disabled={busy} type="number" step="0.01"
                    min={product.manualMode === "profit" ? undefined : "0"} max={product.manualMode === "profit" ? product.price : undefined}
                    placeholder="Unesi RSD" value={product.manualValue ?? ""}
                    onChange={event => updateProduct(order.id, index, "manualValue", event.target.value)} />
                  <small>{product.cost === "" ? "Unesi iznos po komadu." : product.cost < 0 ? "Zarada ne može biti veća od prodajne cene." : `Nabavna: ${rsd(product.cost)} / kom.`}</small>
                </div> : <><input aria-label={`Nabavna cena za ${product.originalName}`} disabled={busy} readOnly type="number" min="0" step="0.01" value={product.cost}
                  title="Cena iz Excel cenovnika. Za promenu izmeni Proizvodi i učitaj najnoviji fajl." />
                  <small>{product.cost === "" ? "Dopuni Proizvodi ili izaberi jednokratni unos." : Number(product.cost) === 0 ? "Proveri nabavnu cenu 0." : "Iz Excel cenovnika"}</small></>}</td>
                <td>{rsd(product.price)}</td>
                <td>{product.cost === "" ? "Unesi cenu" : rsd(money((product.price - Number(product.cost)) * product.quantity))}</td>
              </tr>)}</tbody></table></div>
            </div>
          </details>)}
          <p className={styles.caption}>Prikazane su isporuke (status 5). Nove Bex statuse proveri na stranici Narudžbine. Izbor i izmene ostaju sačuvani dok menjaš strane i kartice.</p>
        </section>}

        {activeTab === "transfer" && <section className={styles.panel} id="sales-panel-transfer" role="tabpanel" aria-labelledby="sales-tab-transfer">
          <h2>Prenesi u Excel i potvrdi upis</h2>
          <p>Izaberi pripremljene porudžbine, kopiraj ih u prvi prazan red kartice Prodaja, pa potvrdi upis ovde.</p>
          <div className={styles.actions}>
            <button disabled={busy || !data.pending.length || pendingIds.length === 100}
              onClick={() => selectVisible(pendingIds, setPendingIds, pendingView.items.map(item => item._id))}>Izaberi na strani</button>
            <button disabled={busy || !pendingIds.length} onClick={() => setPendingIds([])}>Poništi izbor</button>
            <button disabled={busy || !pendingIds.length} onClick={() => run(copy)}>Kopiraj za Excel Online ({rows.length} stavki)</button>
            <button className={styles.primary} disabled={busy || !pendingIds.length} onClick={() => run(confirm)}>Potvrdi da je upisano u Excel</button>
          </div>
          <p className={styles.caption}>Izabrano {pendingIds.length}/100 porudžbina, na svim stranama. Iste stavke nalepi samo jednom.</p>
          {rows.some(row => row.oneOff) && <p className={styles.note}>Jednokratne stavke prenose se sa ručnom nabavnom cenom. Za njihov zbir u Excel kartici Mesečni pregled jednom osveži najnoviji fajl opcijom „Poveži cene u postojećem Excelu“ ispod.</p>}
          {manualCopy && <textarea className={styles.clipboard} aria-label="Podaci za ručno kopiranje" readOnly value={manualCopy}
            onFocus={event => event.target.select()} autoFocus />}
          <Pagination view={pendingView} total={data.pending.length} size={pendingSize} setSize={setPendingSize}
            setPage={setPendingPage} busy={busy} label="Straničenje pripremljenih upisa" />
          {!!data.pending.length && <div className={styles.tableWrap}><table><thead><tr><th>Izbor</th><th>Porudžbina / Bex</th><th>Isporuka</th><th>Proizvodi</th><th>Prihod</th><th>Profit</th></tr></thead>
            <tbody>{pendingView.items.map(record => <tr key={record._id}>
              <td><input type="checkbox" aria-label={`Izaberi pripremu ${record._id.slice(-8)}`}
                disabled={busy || (!pendingIds.includes(record._id) && pendingIds.length === 100)} checked={pendingIds.includes(record._id)}
                onChange={() => toggle(record._id, pendingIds, setPendingIds)} /></td>
              <td>#{record._id.slice(-8)}<small>{record.shipmentId}</small></td><td>{showDate(record.date)}</td>
              <td>{record.rows.map(row => <div key={row.id}>{row.name} ×{row.quantity}{row.oneOff && <small>Jednokratno · ručna nabavna {rsd(row.cost)}</small>}</div>)}</td>
              <td>{rsd(record.revenue)}</td><td>{rsd(record.profit)}</td>
            </tr>)}</tbody></table></div>}
          {!data.pending.length && <p className={styles.empty}>Nema pripremljenih porudžbina koje čekaju upis.</p>}
          {!!pending.length && <p className={styles.transferTotal}>Izabrano: {rows.length} stavki · prihod {rsd(pending.reduce((sum, record) => sum + record.revenue, 0))} · profit {rsd(totalProfit(pending))}</p>}
          <details className={styles.helpDetails}><summary>Druge opcije prenosa i ispravka pripreme</summary>
            <p>Možeš preuzeti samo izabrane stavke ili dopuniti najnoviju preuzetu Excel evidenciju uz proveru duplikata. Dopunjen fajl zatim sačuvaj u svojoj online evidenciji.</p>
            <div className={styles.actions}>
              <button disabled={busy || !pendingIds.length} onClick={() => run(() => download())}>Preuzmi stavke .xlsx</button>
              <button disabled={busy || !pendingIds.length} onClick={() => appendFile.current.click()}>Dopuni postojeći Excel</button>
              <button disabled={busy} onClick={() => linkedPricesFile.current.click()}>Poveži cene u postojećem Excelu</button>
              <button disabled={busy || !pendingIds.length} onClick={() => run(discard)}>Poništi pripremu</button>
            </div>
            <input ref={appendFile} hidden type="file" accept=".xlsx" aria-label="Najnovija glavna Excel evidencija"
              onChange={event => { const file = event.target.files[0]; event.target.value = ""; run(() => upload(file, "append")); }} />
            <input ref={linkedPricesFile} hidden type="file" accept=".xlsx" aria-label="Postojeći Excel za povezivanje nabavnih cena"
              onChange={event => { const file = event.target.files[0]; event.target.value = ""; run(() => upload(file, "link_costs")); }} />
          </details>
        </section>}

        {activeTab === "overview" && <section className={styles.panel} id="sales-panel-overview" role="tabpanel" aria-labelledby="sales-tab-overview">
          <div className={styles.header}><div><h2>Dnevni i mesečni pregled</h2><p>Samo porudžbine za koje si ovde potvrdio upis. Ostale ručne prodaje iz Excela nisu uključene.</p></div>
            <label>Mesec<input type="month" disabled={busy} value={month || data.month} onChange={event => {
              setMonth(event.target.value); setDailyPage(1); setHistoryPage(1);
            }} /></label></div>
          <div className={styles.stats}>
            <div><span>Porudžbine / komadi</span><strong>{totals.orders} / {totals.quantity}</strong></div>
            <div><span>Prihod od robe</span><strong>{rsd(totals.revenue)}</strong></div>
            <div><span>Profit od robe</span><strong>{rsd(totals.profit)}</strong></div>
          </div>
          <Pagination view={dailyView} total={data.daily.length} size={dailySize} setSize={setDailySize}
            setPage={setDailyPage} busy={busy} label="Straničenje dnevnog pregleda" />
          {!!data.daily.length ? <div className={styles.tableWrap}><table><thead><tr><th>Datum isporuke</th><th>Porudžbine</th><th>Komadi</th><th>Prihod</th><th>Profit</th></tr></thead>
            <tbody>{dailyView.items.map(day => <tr key={day.date}><td>{showDate(day.date)}</td><td>{day.orders}</td><td>{day.quantity}</td><td>{rsd(day.revenue)}</td><td>{rsd(day.profit)}</td></tr>)}</tbody></table></div>
            : <p className={styles.empty}>Za izabrani mesec još nema potvrđenih upisa.</p>}
          <details className={styles.history}><summary>Istorija potvrđenih upisa ({data.history.length})</summary>
            <Pagination view={historyView} total={data.history.length} size={historySize} setSize={setHistorySize}
              setPage={setHistoryPage} busy={busy} label="Straničenje istorije" />
            {historyView.items.map(record => <div key={record._id} className={styles.historyRow}>
              <span>{showDate(record.date)} · #{record._id.slice(-8)} · {record.rows.map(row => `${row.name} ×${row.quantity}`).join(", ")} · {rsd(record.revenue)}</span>
              <button disabled={busy} onClick={() => run(() => download([record._id]))}>Preuzmi ponovo</button>
            </div>)}
          </details>
        </section>}

        {activeTab === "help" && <section className={styles.panel} id="sales-panel-help" role="tabpanel" aria-labelledby="sales-tab-help">
          <h2>Kako vodiš prodaju</h2>
          <ol className={styles.steps}>
            <li>U <strong>Narudžbine</strong> proveri Bex statuse. Ovde se pojavljuju isporučene porudžbine (status 5), sa datumom isporuke.</li>
            <li>U <strong>Priprema</strong> proveri nabavne cene, poveži neprepoznate proizvode sa Excel nazivima i izaberi porudžbine. Klikni <strong>Pripremi za Excel</strong>.</li>
            <li>U <strong>Prenos u Excel</strong> klikni <strong>Kopiraj za Excel Online</strong>. U kartici <strong>Prodaja</strong> izaberi kolonu A prvog praznog reda i nalepi Ctrl+V. Prvi unos počinje od <strong>A8</strong>. U <strong>H7</strong> jednom upiši <strong>ID stavke</strong>.</li>
            <li>Proveri rezultat u Excelu, sačekaj čuvanje i ovde klikni <strong>Potvrdi da je upisano u Excel</strong>. Tek tada prodaja ulazi u pregled u aplikaciji.</li>
          </ol>
          <p className={styles.note}>Ako si neke stare porudžbine već uneo u Excel, nemoj ih ponovo lepiti. Pripremi ih, uporedi postojeće redove i samo potvrdi upis.</p>
          <details className={styles.helpDetails}><summary>Proizvod prodat samo jednom, van cenovnika</summary>
            <p>U izboru proizvoda odaberi „Jednokratni proizvod — ručni unos“. Naziv i prodajna cena uzimaju se iz porudžbine. Izaberi „Nabavna / kom.“ ili „Zarada / kom.“ i unesi stvarni iznos u RSD po komadu. Ako je prodajna 320, a zarada 20 RSD, nabavna je 300 RSD.</p>
            <p>Takvu stavku možeš pripremiti i kopirati zajedno sa ostalim proizvodima. Ne dodaje se u stalni cenovnik. Njena ručna nabavna cena ostaje sačuvana i posle kasnijeg učitavanja cenovnika.</p>
            <p>Za mesečni zbir u Excelu jednom osveži najnoviji fajl opcijom „Poveži cene u postojećem Excelu“. Dnevni i mesečni pregled u aplikaciji uključuju jednokratne prodaje čim potvrdiš upis.</p>
          </details>
          <details className={styles.helpDetails}><summary>Cene, prihod i profit</summary>
            <p>Nabavne cene su {data.catalogUpdatedAt ? "iz poslednjeg učitanog fajla" : "iz tvog poslatog Excel primera"}. Posle promene cenovnika preuzmi najnoviju online tabelu i klikni „Učitaj cene iz Excela“ u Priprema. Prazne cene moraš dopuniti; proveri i cene upisane kao 0.</p>
            <p>Prodajna cena i količina dolaze iz porudžbine i ostaju sačuvane. Nabavna cena u Excelu uzima se formulom iz kartice Proizvodi: izmena nabavne cene menja i profit starih prodaja. Admin panel koristi poslednji učitan cenovnik, zato posle izmena učitaj najnoviji fajl. Nabavne cene menjaš u Proizvodi; ovde se samo prikazuju.</p>
            <p>Prihod = količina × prodajna cena. Profit od robe = prihod − nabavna vrednost. Poštarina, porezi i drugi troškovi nisu uključeni. Bex isplata prikazuje se odvojeno od isporuke.</p>
            <p>Primer: PF Vobler Žuti, 1 komad, nabavna 580 RSD, prodajna 1.290 RSD → prihod 1.290 RSD i profit od robe 710 RSD.</p>
            <p>Grbave: nabavna 1.500 RSD i prodajna 1.500 RSD → profit 0 RSD po komadu.</p>
          </details>
          <details className={styles.helpDetails}><summary>Excel fajlovi, duplikati i mesečni pregled</summary>
            <p>Kopiranje prenosi osam kolona A:H, zajedno sa formulama za prihod i profit. Iste stavke nalepi samo jednom; ručno lepljenje ne može samo da spreči duplikat.</p>
            <p>„Dopuni postojeći Excel“ dopunjava najnoviji preuzeti .xlsx i preskače stavke sa istim ID-em. Preuzeti dopunjen fajl zatim sačuvaj na OneDrive/SharePoint kao glavnu evidenciju. Dopuna popravlja formule i proširuje obračune preko 2.000 redova. Originalni šablon računa do reda 2007.</p>
            <p>Za već upisane prodaje koristi „Poveži cene u postojećem Excelu“ u kartici Prenos u Excel, pod drugim opcijama. Izaberi najnoviji fajl: povezaće nabavne cene postojećih redova, bez novih prodaja. Sačuvaj preuzet fajl u online evidenciji.</p>
            <p>„Preuzmi stavke .xlsx“ daje samo izabrane porudžbine, kao zaseban pregled. Taj fajl nije zamena za glavnu evidenciju.</p>
            <p>U Excelu izaberi prvi dan meseca u „Mesečni pregled“, ćelija B4. Pregled u aplikaciji obuhvata samo ovde potvrđene upise; druge ručne prodaje iz Excela nisu uključene.</p>
          </details>
        </section>}
      </>}
      {busy && <p role="status">Obrađujem…</p>}
    </div>
  </Layout>;
}
