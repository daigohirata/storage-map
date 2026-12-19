import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Archive, ArrowDown, ChevronRight, ChevronUp, CircleHelp, HardDrive, LoaderCircle, Play, RefreshCw, ShieldAlert, Square, Folder } from "lucide-react";

type Progress = { filesSeen: number; directoriesSeen: number; unreadable: number; elapsedSeconds: number };
type Item = { path: string; name: string; bytes: number; isDirectory: boolean };
type Result = { root: string; items: Item[]; filesSeen: number; directoriesSeen: number; unreadable: number; cancelled: boolean; elapsedSeconds: number };

const formatBytes = (value: number) => {
  if (!Number.isFinite(value) || value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  const index = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1);
  return `${(value / 1024 ** index).toFixed(index > 1 ? 1 : 0)} ${units[index]}`;
};

export default function App() {
  const [progress, setProgress] = useState<Progress | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [currentPath, setCurrentPath] = useState("/");

  useEffect(() => {
    let disposed = false;
    const unlisten = Promise.all([
      listen<Progress>("scan:progress", (event) => !disposed && setProgress(event.payload)),
      listen<Result>("scan:complete", (event) => {
        if (!disposed) { setResult(event.payload); setProgress(null); }
      }),
      listen<string>("scan:error", (event) => {
        if (!disposed) { setError(event.payload); setProgress(null); }
      }),
    ]);
    return () => { disposed = true; void unlisten.then((fns) => fns.forEach((fn) => fn())); };
  }, []);

  const topLevel = useMemo(() => {
    if (!result) return [];
    return result.items
      .filter((item) => item.isDirectory && item.path !== currentPath && item.path.slice(0, item.path.lastIndexOf("/")) === (currentPath === "/" ? "" : currentPath))
      .sort((a, b) => b.bytes - a.bytes);
  }, [result, currentPath]);
  const total = result?.items.find((item) => item.path === "/")?.bytes ?? topLevel.reduce((sum, item) => sum + item.bytes, 0);

  async function startScan() {
    setError(""); setResult(null); setCurrentPath("/"); setProgress({ filesSeen: 0, directoriesSeen: 0, unreadable: 0, elapsedSeconds: 0 });
    try { await invoke("start_scan"); } catch (cause) { setProgress(null); setError(String(cause)); }
  }

  async function cancelScan() {
    try { await invoke("cancel_scan"); } catch (cause) { setError(String(cause)); }
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand"><div className="brand-mark"><HardDrive size={18} /></div><span>Storage <b>Map</b></span></div>
        <div className="scope"><span className="scope-dot" />システム全体 <span className="scope-path">/</span></div>
        <button className="icon-button" aria-label="ヘルプ"><CircleHelp size={18} /></button>
      </header>

      <section className="intro">
        <div><p className="eyebrow">DISK OVERVIEW</p><h1>ストレージの使い方を、<span>ひと目で。</span></h1><p className="subtitle">Mac 全体をスキャンして、容量を使っている場所を見つけます。</p></div>
        <div className="intro-actions">
          {progress ? <button className="button button-stop" onClick={cancelScan}><Square size={15} fill="currentColor" /> スキャンを停止</button> : <button className="button button-primary" onClick={startScan}><Play size={16} fill="currentColor" />{result ? "再スキャン" : "スキャンを開始"}</button>}
          {result && <span className="last-scan"><RefreshCw size={13} /> {result.elapsedSeconds.toFixed(1)} 秒で完了</span>}
        </div>
      </section>

      {error && <div className="error-banner"><ShieldAlert size={17} />{error}</div>}

      {progress ? <section className="scan-state card">
        <div className="scan-spinner"><LoaderCircle size={21} /></div>
        <div className="scan-copy"><strong>ストレージをスキャンしています</strong><span>ファイルの内容は開かず、容量情報だけを読み取ります。</span></div>
        <div className="scan-numbers"><b>{progress.filesSeen.toLocaleString()}</b><span>ファイル</span><b>{progress.directoriesSeen.toLocaleString()}</b><span>フォルダ</span></div>
      </section> : null}

      <section className="summary-grid">
        <article className="card total-card"><div className="card-label"><span>集計した割当容量</span><Archive size={16} /></div><div className="big-number">{result ? formatBytes(total) : "—"}</div><div className="muted">{result ? `${result.filesSeen.toLocaleString()} ファイルを集計` : "スキャンを実行すると表示されます"}</div><div className="capacity-track"><div style={{ width: result ? "100%" : "0%" }} /></div><div className="track-caption"><span>読み取り可能な範囲</span><span>{result ? "割当ブロック換算" : "未スキャン"}</span></div></article>
        <article className="card status-card"><div className="card-label"><span>スキャン状態</span><span className={`status-pill ${result ? "done" : "idle"}`}><i />{result ? (result.cancelled ? "停止" : "完了") : progress ? "実行中" : "待機中"}</span></div><div className="status-main">{result ? <><strong>{result.directoriesSeen.toLocaleString()}</strong><span>フォルダを確認</span></> : <><strong>全体スキャン</strong><span>起点: /</span></>}</div><div className="status-foot"><span>経過時間</span><b>{progress ? `${progress.elapsedSeconds.toFixed(0)} 秒` : result ? `${result.elapsedSeconds.toFixed(1)} 秒` : "—"}</b></div></article>
      </section>

      <section className="card visualization-card">
        <div className="section-heading"><div><p className="eyebrow">SPACE BREAKDOWN</p><h2>フォルダ別の使用量</h2><div className="path-nav">{currentPath !== "/" && <button onClick={() => setCurrentPath(currentPath.slice(0, currentPath.lastIndexOf("/")) || "/")}><ChevronUp size={13} /> 上の階層</button>}<span>{currentPath}</span></div></div><button className="sort-button">容量順 <ArrowDown size={14} /></button></div>
        {topLevel.length > 0 ? <>
          <div className="treemap" aria-label="トップレベルフォルダの容量比率">
            {topLevel.slice(0, 12).map((item, index) => <button key={item.path} className={`tile tone-${index % 6}`} style={{ flexGrow: Math.max(item.bytes, 1), flexBasis: `${Math.max(10, Math.sqrt(item.bytes / Math.max(total, 1)) * 100)}%` }} title={`${item.path}: ${formatBytes(item.bytes)}`} onClick={() => setCurrentPath(item.path)}><Folder size={15} /><span>{item.name}</span><b>{formatBytes(item.bytes)}</b></button>)}
          </div>
          <div className="folder-list">{topLevel.slice(0, 10).map((item, index) => <button className="folder-row" key={item.path} onClick={() => setCurrentPath(item.path)}><span className={`folder-icon tone-${index % 6}`}><Folder size={16} /></span><span className="folder-name">{item.name}</span><div className="row-meter"><i style={{ width: `${Math.max(1, item.bytes / Math.max(topLevel[0]?.bytes ?? 1, 1) * 100)}%` }} /></div><b className="folder-size">{formatBytes(item.bytes)}</b><ChevronRight size={16} className="row-chevron" /></button>)}</div>
        </> : <div className="empty-state"><div className="empty-icon"><HardDrive size={23} /></div><strong>{result ? "この階層にフォルダはありません" : "まだスキャンしていません"}</strong><span>{result ? "上の階層へ戻るか、別のフォルダを開いてください。" : "スキャンを開始すると、容量の大きいフォルダをここに表示します。"}</span></div>}
      </section>

      <footer className="footer-note"><ShieldAlert size={15} /><span>読み取り専用でスキャンします。権限がない場所はスキップされることがあります。</span>{result && result.unreadable > 0 && <b>{result.unreadable.toLocaleString()} 件をスキップ</b>}</footer>
    </main>
  );
}
