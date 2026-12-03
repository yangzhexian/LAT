import { Button } from "./components/Controls";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { MathJaxContext } from "better-react-mathjax";
import { ModelSelector } from "./features/model-setup/ModelSelector";
import { TranslatorWorkspace } from "./features/translator/TranslatorWorkspace";
import {
  cancelDownload,
  downloadModelStream,
  ensureGateway,
  getDownloadEnvironment,
  getStatus,
  invalidateGatewaySession,
  loadModel,
  selectDataDirectory,
  setDataDirectory,
  setTelemetryInterval,
  unloadModel,
} from "./lib/api";
import { usePersistentSettings } from "./lib/settings";
import { modelDisplayName } from "./lib/modelName";
import { useSelectionIntegration } from "./lib/selectionIntegration";
import { mathJaxConfig } from "./lib/mathjax";
import type {
  AppScreen,
  DownloadEvent,
  DownloadState,
  LocalStatus,
} from "./types";
import "./styles.css";
import "./components/controls.css";

const DEFAULT_DOWNLOAD_MODEL = "hy-mt2-7b:q6_k";
const EMPTY_DOWNLOAD_STATE: DownloadState = {
  busy: false,
  percent: 0,
  phase: "",
  status: "",
  error: "",
  speedMiB: 0,
  fileIndex: 0,
  fileCount: 0,
  fileName: "",
  cancelRequested: false,
  environment: null,
};

export default function App() {
  const [screen, setScreen] = useState<AppScreen>("loading");
  const [status, setStatus] = useState<LocalStatus | null>(null);
  const [selectedModel, setSelectedModel] = useState("");
  const [downloadModel, setDownloadModel] = useState(DEFAULT_DOWNLOAD_MODEL);
  const [settings, setSettings] = usePersistentSettings();
  const selection = useSelectionIntegration(settings, setSettings);
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let active: AbortController | null = null;
    async function configure() {
      active = new AbortController();
      const timeout = setTimeout(() => active?.abort(), 4500);
      try { await setTelemetryInterval(settings.telemetryInterval, active.signal); }
      catch { if (!stopped) timer = setTimeout(() => void configure(), 1000); }
      finally { clearTimeout(timeout); }
    }
    void configure();
    return () => { stopped = true; clearTimeout(timer); active?.abort(); };
  }, [settings.telemetryInterval]);
  const [busy, setBusy] = useState(false);
  const [modelTransition, setModelTransition] = useState<"loading" | "unloading" | null>(null);
  const modelOperation = useRef(false);
  const [download, setDownload] = useState<DownloadState>(EMPTY_DOWNLOAD_STATE);
  const cancelRequestedRef = useRef(false);
  const [customDirectoryOpen, setCustomDirectoryOpen] = useState(false);
  const [directoryDraft, setDirectoryDraft] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!window.__TAURI_INTERNALS__) return;
    let stopped = false;
    const cleanup: (() => void)[] = [];
    void import("@tauri-apps/api/event").then(async ({ listen }) => {
      for (const event of ["gateway-error", "gateway-terminated"]) {
        const unlisten = await listen(event, () => {
          if (stopped) return;
          invalidateGatewaySession();
          setScreen((current) => current === "translator" ? "select" : current);
          setStatus((previous) => previous ? { ...previous, ready: false, owned_process: false, active_model: null, running_models: [] } : previous);
          setError("本地网关已断开，工作区内容已保留。重新启用模型可恢复连接。");
        });
        if (stopped) unlisten(); else cleanup.push(unlisten);
      }
    }).catch(() => {});
    return () => { stopped = true; cleanup.forEach((unlisten) => unlisten()); };
  }, []);

  async function refresh() {
    const next = await getStatus();
    setStatus(next);
    const active = next.ready ? next.active_model || next.running_models?.[0]?.name || next.resolved_model : "";
    if (active) {
      setSettings((current) => current.lastUsedModel === active ? current : { ...current, lastUsedModel: active });
    }
    setSelectedModel((current) => {
      if (active) return active;
      const installed = next.models?.map((model) => model.name) ?? [];
      return [current, settings.lastUsedModel, next.resolved_model].find((id) => id && installed.includes(id)) || installed[0] || "";
    });
    return next;
  }

  async function refreshSetup() {
    await refresh();
    try {
      const environment = await getDownloadEnvironment(downloadModel);
      setDownload((current) => ({ ...current, environment }));
      if (!downloadModel && environment.recommended_model) {
        setDownloadModel(environment.recommended_model);
      }
    } catch {
      // The download card can still render its installed-model state if GPU probing is unavailable.
    }
  }

  useEffect(() => {
    void (async () => {
      try {
        setScreen("loading");
        await ensureGateway();
        if (settings.dataDirectory) {
          await setDataDirectory(settings.dataDirectory);
        }
        const next = await refresh();
        try {
          const environment = await getDownloadEnvironment(next.resolved_model || DEFAULT_DOWNLOAD_MODEL);
          setDownload((current) => ({ ...current, environment }));
          setDownloadModel(environment.recommended_model || next.resolved_model || DEFAULT_DOWNLOAD_MODEL);
        } catch {
          // GPU probing is advisory; model discovery remains usable if nvidia-smi is unavailable.
        }
        setScreen(next.ready ? "translator" : "select");
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : String(reason));
        setScreen("error");
      }
    })();
  }, []);

  function toggleCustomDirectory() {
    setCustomDirectoryOpen((current) => {
      const next = !current;
      if (next) {
        setDirectoryDraft(settings.dataDirectory || status?.runtime?.root_dir || ".lat-runtime");
      }
      return next;
    });
  }

  async function applyDirectory(path = directoryDraft): Promise<boolean> {
    const root = path.trim();
    if (!root) {
      setDownload((current) => ({ ...current, error: "模型路径不能为空" }));
      return false;
    }
    try {
      await setDataDirectory(root);
      setDirectoryDraft(root);
      setSettings((current) => ({ ...current, dataDirectory: root }));
      await refreshSetup();
      setDownload((current) => ({ ...current, error: "" }));
      return true;
    } catch (reason) {
      setDownload((current) => ({
        ...current,
        error: reason instanceof Error ? reason.message : String(reason),
      }));
      return false;
    }
  }

  async function chooseDirectory() {
    try {
      const selected = await selectDataDirectory();
      if (selected) {
        await applyDirectory(selected);
      }
    } catch (reason) {
      setDownload((current) => ({
        ...current,
        error: reason instanceof Error ? reason.message : String(reason),
      }));
    }
  }

  async function ensureDataDirectory(): Promise<boolean> {
    const root =
      settings.dataDirectory ||
      directoryDraft.trim() ||
      status?.runtime?.root_dir ||
      ".lat-runtime";
    if (root === settings.dataDirectory && settings.dataDirectory) {
      return true;
    }
    return applyDirectory(root);
  }

  async function enableSelectedModel() {
    if (modelOperation.current || busy) return;
    modelOperation.current = true;
    setModelTransition("loading");
    setBusy(true);
    setError("");
    try {
      await ensureGateway();
      await loadModel(selectedModel);
      const next = await refresh();
      if (!next.ready) throw new Error("模型尚未就绪，请查看本地日志后重试");
      setStatus(next);
      setScreen("translator");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      modelOperation.current = false;
      setModelTransition(null);
      setBusy(false);
    }
  }

  async function disableModel() {
    if (modelOperation.current || busy || selection.busy) return;
    modelOperation.current = true;
    setModelTransition("unloading");
    setError("");
    setBusy(true);
    try {
      await unloadModel(status?.active_model || selectedModel);
      const next = await refresh();
      if (next.ready) throw new Error("模型仍在运行，关闭未完成");
      setStatus(next);
      setScreen("select");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      modelOperation.current = false;
      setModelTransition(null);
      setBusy(false);
    }
  }

  async function stopDownload() {
    if (!download.busy || download.cancelRequested) return;
    cancelRequestedRef.current = true;
    setDownload((current) => ({
      ...current,
      cancelRequested: true,
      status: "正在请求停止",
    }));
    try {
      await cancelDownload();
    } catch (reason) {
      cancelRequestedRef.current = false;
      setDownload((current) => ({
        ...current,
        cancelRequested: false,
        error: reason instanceof Error ? reason.message : String(reason),
      }));
    }
  }

  async function downloadSelectedModel() {
    cancelRequestedRef.current = false;
    setBusy(true);
    setDownload((current) => ({
      ...current,
      busy: true,
      percent: 0,
      phase: "",
      status: "正在检测 GPU 总显存",
      error: "",
      speedMiB: 0,
      fileIndex: 0,
      fileCount: 0,
      fileName: "",
      cancelRequested: false,
    }));
    setError("");
    try {
      if (!(await ensureDataDirectory()) || cancelRequestedRef.current) {
        setDownload((current) => ({ ...current, busy: false, status: "已取消" }));
        return;
      }
      const environment = await getDownloadEnvironment(downloadModel);
      setDownload((current) => ({ ...current, environment, status: "准备下载" }));
      if (environment.status !== "ready") {
        const detail = [environment.message, environment.suggestion, "仍要继续下载吗？"]
          .filter(Boolean)
          .join("\n\n");
        if (!window.confirm(detail) || cancelRequestedRef.current) {
          setDownload((current) => ({ ...current, busy: false, status: "已取消" }));
          return;
        }
      }
      const outcome = await downloadModelStream(downloadModel, (event: DownloadEvent) => {
        if (event.type === "error") {
          setDownload((current) => ({ ...current, error: event.message || "模型下载失败" }));
          return;
        }
        setDownload((current) => ({
          ...current,
          phase: event.phase || current.phase,
          percent: event.percent ?? current.percent,
          status: event.message || event.status || current.status,
          speedMiB: event.speed_mib_per_second ?? current.speedMiB,
          fileIndex: event.file_index ?? current.fileIndex,
          fileCount: event.file_count ?? current.fileCount,
          fileName: event.file_name ?? current.fileName,
          cancelRequested: event.status === "cancelled" ? false : current.cancelRequested,
        }));
      });
      if (outcome === "cancelled") {
        cancelRequestedRef.current = false;
        setDownload((current) => ({ ...current, status: "已取消", cancelRequested: false }));
        return;
      }
      const downloaded = await refresh();
      if (!downloaded.runtime?.verified || !downloaded.model?.verified) {
        setDownload((current) => ({
          ...current,
          status: "下载未完成",
          error: "下载流已结束 但运行时或模型校验未通过",
        }));
        return;
      }
      setSelectedModel(downloadModel);
      setModelTransition("loading");
      await loadModel(downloadModel);
      const next = await refresh();
      if (!next.ready) {
        setDownload((current) => ({
          ...current,
          status: "模型启动失败",
          error: "模型文件已校验 但 llama.cpp 未能启动 请查看日志",
        }));
        return;
      }
      setStatus(next);
      setScreen("translator");
    } catch (reason) {
      setDownload((current) => ({
        ...current,
        error: reason instanceof Error ? reason.message : String(reason),
      }));
    } finally {
      cancelRequestedRef.current = false;
      setModelTransition(null);
      setBusy(false);
      setDownload((current) => ({ ...current, busy: false, cancelRequested: false }));
    }
  }

  let content: ReactNode;
  if (screen === "loading") {
    content = (
      <section className="loading-screen">
        <div className="spinner" />
        <h1>正在启动本地服务</h1>
        <p>检测 llama.cpp 和本地模型…</p>
      </section>
    );
  } else if (screen === "error") {
    content = (
      <section className="loading-screen">
        <div className="error-icon">!</div>
        <h1>无法启动 LAT</h1>
        <p>{error}</p>
        <Button type="button" className="primary-button" onClick={() => window.location.reload()}>
          重新连接
        </Button>
      </section>
    );
  } else if (screen === "select") {
    content = (
      <ModelSelector
        status={status}
        selectedModel={selectedModel}
        downloadModel={downloadModel}
        loading={busy}
        error={error}
        dataDirectory={settings.dataDirectory}
        defaultDataDirectory={status?.runtime?.root_dir || ".lat-runtime"}
        directoryDraft={directoryDraft}
        customDirectoryOpen={customDirectoryOpen}
        onSelect={setSelectedModel}
        onSelectDownloadModel={setDownloadModel}
        onEnable={() => void enableSelectedModel()}
        onDownload={() => void downloadSelectedModel()}
        onCancelDownload={() => void stopDownload()}
        onOpenCustomDirectory={toggleCustomDirectory}
        onDirectoryDraftChange={setDirectoryDraft}
        onApplyDirectory={() => void applyDirectory()}
        onChooseDirectory={() => void chooseDirectory()}
        onRefresh={() => {
          setError("");
          void refreshSetup().catch((reason) => {
            setError(reason instanceof Error ? reason.message : String(reason));
          });
        }}
        download={download}
      />
    );
  } else {
    content = null;
  }

  return (
    <MathJaxContext version={3} config={mathJaxConfig} src="/mathjax/tex-chtml.js">
      {(screen === "loading" || screen === "error") && content}
      {status && <div inert={modelTransition !== null} hidden={screen === "loading" || screen === "error"}>
        <TranslatorWorkspace status={status} selectedModel={selectedModel} settings={settings} modelBusy={busy} selectionBusy={selection.busy}
          selectionTransfer={selection.transfer} selectionError={selection.error} selectionPaused={selection.paused}
          setupContent={screen === "select" ? content : null} modelError={error}
          onSettingsChange={(next) => setSettings((current) => ({ ...current, ...next }))}
          onDisable={() => void disableModel()} />
      </div>}
      {modelTransition && <div className="model-transition" role="status" aria-live="polite">
        <div className={"model-transition-card " + modelTransition}>
          <div className="model-orbit"><span /><span /><span /></div>
          <p className="settings-kicker">Local Intelligence</p>
          <h2>{modelTransition === "loading" ? "正在唤醒模型" : "正在关闭模型"}</h2>
          <p>{modelTransition === "loading" ? "正在加载本地模型，准备翻译工作区…" : "正在结束模型进程并释放显存…"}</p>
          <span className="model-transition-note">{modelDisplayName(selectedModel || status?.model_configured, status?.models?.find((model) => model.name === selectedModel)?.label)}</span>
        </div>
      </div>}
    </MathJaxContext>
  );
}
