import React, { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { useTheme } from "../theme/ThemeContext";
import { EXAMPLE_CIRCUITS } from "../data/examples";
import { getBlock } from "../blocks/blockCatalog";
import {
  activeDoc,
  blankDocument,
  blockToDocument,
  canRedo,
  canUndo,
  cloneSchematic,
  createStudioState,
  exampleToDocument,
  isDirty,
  studioReducer,
} from "../editor/studioState";
import { deleteSelection, resetDesignators, rotateSelection, selectionExists } from "../editor/editing";
import { parseDocument, serializeDocument } from "../editor/documentFile";
import { newId } from "../model/catalog";
import type { CircuitDocument, PublishedCircuit, Selection, Tool } from "../model/types";
import { checkSchematic, extractNets } from "../netlist/netExtraction";
import { countPins, generateNetlist } from "../netlist/spiceExport";
import { applyDeckValues } from "../netlist/deckEdit";
import { runSpice } from "../worker/spiceClient";
import {
  DEFAULT_AUTHOR,
  deleteProjectLocal,
  downloadText,
  listProjectsLocal,
  loadAuthorProfile,
  loadPublishedCircuits,
  publishCircuit,
  readFileAsText,
  saveAuthorProfile,
  saveProjectLocal,
  unpublishCircuit,
  type StoredProject,
} from "../storage/localStaticAdapter";
import { MenuBar } from "../ui/MenuBar";
import { Toolbar } from "../ui/Toolbar";
import { TabStrip } from "../ui/TabStrip";
import { LibraryPanel } from "../ui/LibraryPanel";
import { RightPanel, type RightTab, type SimEntry } from "../ui/RightPanel";
import { StatusBar } from "../ui/StatusBar";
import { GalleryView } from "../ui/GalleryView";
import { LearnView } from "../ui/LearnView";
import { GuideView } from "../ui/GuideView";
import { DesignControlsView } from "../ui/DesignControlsView";
import { BugReportDialog, ConfirmCloseDialog, ProfileDialog, PublishDialog, ShortcutsDialog } from "../ui/Modals";
import { AttributeEditorDialog } from "../ui/AttributeEditor";
import { hasAttributeFields } from "../model/params";
import { SchematicCanvas } from "../canvas/SchematicCanvas";
import { copyText } from "../ui/clipboard";
import { Icon } from "../ui/icons";
import type { ViewId } from "../ui/nav";
import { applyTran, fileStem, isTypingTarget, parseTime, type ModalState, type StatusTone } from "./studioHelpers";

export const StudioApp: React.FC = () => {
  const { theme } = useTheme();
  const [state, dispatch] = useReducer(studioReducer, null, () => createStudioState(exampleToDocument(EXAMPLE_CIRCUITS[0])));
  const active = activeDoc(state);

  // The editor is home: open straight onto the sheet with both side panels
  // closed so the first screen is the circuit, the parts row and Run.
  const [view, setView] = useState<ViewId>("editor");
  const [guideId, setGuideId] = useState<string>("common-source");
  /** Hand-edited deck per document id. Ephemeral; reset when the doc closes. */
  const [deckOverrides, setDeckOverrides] = useState<Record<string, { text: string; base: string }>>({});
  const [tool, setTool] = useState<Tool>({ kind: "select" });
  const [selection, setSelection] = useState<Selection>(null);
  const [gridOn, setGridOn] = useState(true);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [rightOpen, setRightOpen] = useState(false);
  const [rightTab, setRightTab] = useState<RightTab>("study");
  const [sims, setSims] = useState<Record<string, SimEntry>>({});
  const [tranStep, setTranStep] = useState("1m");
  const [tranStop, setTranStop] = useState("10m");
  const [projects, setProjects] = useState<StoredProject[]>([]);
  const [published, setPublished] = useState<PublishedCircuit[]>(() => loadPublishedCircuits());
  const [author, setAuthor] = useState<string>(() => loadAuthorProfile());
  const [modal, setModal] = useState<ModalState>(null);
  const [status, setStatus] = useState<{ text: string; tone: StatusTone }>({
    text: "Simple chip design — place parts, double-click a part to set its value, then press Run.",
    tone: "info",
  });
  const fileInputRef = useRef<HTMLInputElement>(null);

  const schematic = active?.doc.schematic ?? null;
  const activeSim = active ? sims[active.doc.id] ?? null : null;

  const notify = (text: string, tone: StatusTone = "info") => setStatus({ text, tone });

  /* ------------------------------ derived state ------------------------------ */

  const freshCheck = useMemo(() => (schematic ? checkSchematic(schematic) : null), [schematic]);

  const counts = useMemo(() => {
    if (!schematic) return null;
    return {
      components: schematic.components.length,
      wires: schematic.wires.length,
      nets: extractNets(schematic).nets.size,
      pins: countPins(schematic),
    };
  }, [schematic]);

  const tranError = useMemo(() => {
    const step = parseTime(tranStep);
    const stop = parseTime(tranStop);
    if (step === null) return "Step must be a positive time such as 1m, 100u, or 10n.";
    if (stop === null) return "Stop time must be a positive time such as 10m or 1.";
    if (step > stop) return "Step must not be longer than the stop time.";
    return null;
  }, [tranStep, tranStop]);

  const displayNetlist = useMemo(() => {
    if (!active) return "";
    const { doc } = active;
    const netlist = generateNetlist(doc.schematic, {
      name: doc.name,
      format: doc.format,
      process: doc.process,
      header: doc.description.trim() || undefined,
    });
    const step = tranError ? "1m" : tranStep.trim();
    const stop = tranError ? "10m" : tranStop.trim();
    return applyTran(netlist, doc.format, step, stop);
  }, [active, tranError, tranStep, tranStop]);

  /** The deck the user sees, copies, exports and simulates (edited override wins). */
  const activeOverride = active ? deckOverrides[active.doc.id] ?? null : null;
  const activeNetlist = activeOverride ? activeOverride.text : displayNetlist;

  /* -------------------------------- effects -------------------------------- */

  // A different active tab gets a fresh tool and selection.
  useEffect(() => {
    setSelection(null);
    setTool({ kind: "select" });
  }, [state.activeId]);

  // Drop selections that point at items removed by undo, redo, or deletion.
  useEffect(() => {
    if (schematic && selection && !selectionExists(schematic, selection)) setSelection(null);
  }, [schematic, selection]);

  // Close the attribute dialog when its component disappears or the document changes.
  useEffect(() => {
    if (modal?.kind !== "attributes") return;
    const comp = schematic?.components.find((c) => c.id === modal.id);
    if (!comp || !hasAttributeFields(comp.type)) setModal(null);
  }, [modal, schematic]);

  const refreshProjects = async () => {
    try {
      setProjects(await listProjectsLocal());
    } catch {
      // IndexedDB may be unavailable (private mode); the gallery simply shows none.
    }
  };

  useEffect(() => {
    if (view === "gallery") void refreshProjects();
  }, [view]);

  /* ------------------------------- navigation ------------------------------- */

  const handleView = (next: ViewId) => {
    setModal(null);
    if (next === "guide") return;
    if (next === view && next !== "editor") return;
    setView(next);
    if (next === "editor") {
      notify(active ? `Editing “${active.doc.name}” — double-click a part to edit it, or press Run.` : "No open schematics — create a blank sheet or open an example from Examples.");
    } else {
      setTool({ kind: "select" });
      setSelection(null);
      if (next === "gallery") notify("Examples — open a worked circuit, edit it, and press Run.");
      else if (next === "learn") notify("Guides — reference notes on analog and mixed-signal building blocks.");
      else notify("Blocks — reusable building blocks traced from requirements to verification evidence.");
    }
  };

  const handleOpenGuide = (id: string) => {
    setModal(null);
    setGuideId(id);
    setView("guide");
    setTool({ kind: "select" });
    setSelection(null);
    notify("Circuit guide — read the schematic, applications, and design limits, or open the example to experiment.", "info");
  };

  const openDocument = (doc: CircuitDocument) => {
    dispatch({ type: "open", document: doc });
    setView("editor");
    setTool({ kind: "select" });
    setSelection(null);
    setRightTab(doc.exampleId || doc.blockId ? "study" : "inspect");
    notify(`Opened “${doc.name}” — press Run to simulate.`, "info");
  };

  const handleOpenExample = (id: string) => {
    const example = EXAMPLE_CIRCUITS.find((e) => e.id === id);
    if (!example) {
      notify("That example is not available.", "error");
      return;
    }
    if (example.sim) {
      setTranStep(example.sim.step);
      setTranStop(example.sim.stop);
    }
    openDocument(exampleToDocument(example));
  };

  const handleOpenBlock = (blockId: string) => {
    const block = getBlock(blockId);
    if (!block) {
      notify(`Design block “${blockId}” was not found.`, "error");
      return;
    }
    openDocument(blockToDocument(block));
  };

  const handleOpenSaved = (project: StoredProject) => {
    openDocument({ ...project.document, schematic: cloneSchematic(project.document.schematic) });
  };

  const handleOpenPublished = (circuit: PublishedCircuit) => {
    openDocument({
      id: `pubdoc-${circuit.id}`,
      name: circuit.title,
      schematic: cloneSchematic(circuit.schematic),
      process: circuit.process,
      format: "spice",
      description: circuit.description,
    });
  };

  const handleDeleteSaved = async (id: string) => {
    try {
      await deleteProjectLocal(id);
      await refreshProjects();
      notify("Saved project deleted.", "ok");
    } catch (err) {
      notify(err instanceof Error ? `Could not delete the project: ${err.message}` : "Could not delete the project.", "error");
    }
  };

  const handleDeletePublished = (id: string) => {
    setPublished(unpublishCircuit(id));
    notify("Snapshot removed from the local gallery.", "ok");
  };

  const handleNew = () => {
    const doc = blankDocument(`Untitled ${state.docs.length + 1}`);
    dispatch({ type: "open", document: doc });
    setModal(null);
    setView("editor");
    setTool({ kind: "select" });
    setSelection(null);
    setRightTab("inspect");
    notify("New blank schematic created — pick a part from the toolbar to start.", "info");
  };

  const handleActivate = (id: string) => {
    if (id === state.activeId) return;
    dispatch({ type: "activate", id });
  };

  /* ----------------------------- document edits ----------------------------- */

  const handleTool = (next: Tool) => {
    setTool(next);
    if (next.kind !== "select") setSelection(null);
  };

  const handleUndo = () => {
    if (!active || !canUndo(active)) return;
    dispatch({ type: "undo" });
    notify("Undid the last change.", "info");
  };

  const handleRedo = () => {
    if (!active || !canRedo(active)) return;
    dispatch({ type: "redo" });
    notify("Redid the change.", "info");
  };

  const handleDelete = () => {
    if (!active || !selection) return;
    const next = deleteSelection(active.doc.schematic, selection);
    if (next === active.doc.schematic) return;
    dispatch({ type: "commit", schematic: next });
    setSelection(null);
    notify("Deleted the selected item.", "info");
  };

  const handleRotate = () => {
    if (!active || !selection) return;
    const next = rotateSelection(active.doc.schematic, selection);
    if (next === active.doc.schematic) {
      notify("Only components rotate — wires keep their endpoints.", "info");
      return;
    }
    dispatch({ type: "commit", schematic: next });
    notify("Rotated the selected component.", "info");
  };

  const handleTidy = () => {
    if (!active) return;
    const next = resetDesignators(active.doc.schematic);
    if (next === active.doc.schematic) {
      notify("Designators are already tidy.", "info");
      return;
    }
    dispatch({ type: "commit", schematic: next });
    notify("Designators renumbered in reading order.", "ok");
  };

  const handleCheck = () => {
    if (!active) return;
    const result = checkSchematic(active.doc.schematic);
    dispatch({ type: "checked", check: result });
    if (result.errors.length || result.warnings.length) {
      // Show the findings in the side panel's Netlist tab, where each message
      // links back to the part or net that needs attention.
      setRightOpen(true);
      setRightTab("netlist");
    }
    if (result.errors.length) {
      notify(
        `Check found ${result.errors.length} error${result.errors.length === 1 ? "" : "s"} and ${result.warnings.length} warning${
          result.warnings.length === 1 ? "" : "s"
        }. See the Netlist tab for details.`,
        "error"
      );
    } else if (result.warnings.length) {
      notify(`Check finished — no errors, ${result.warnings.length} warning${result.warnings.length === 1 ? "" : "s"}.`, "warn");
    } else {
      notify("Check passed — no problems found.", "ok");
    }
  };

  /* --------------------------- persistence & files --------------------------- */

  const saveDoc = async (docId: string): Promise<boolean> => {
    const ds = state.docs.find((d) => d.doc.id === docId);
    if (!ds) return false;
    const snapshot = ds.doc.schematic;
    const toStore: CircuitDocument = { ...ds.doc, savedAt: Date.now() };
    try {
      await saveProjectLocal(toStore);
      dispatch({ type: "markSaved", id: docId, schematic: snapshot });
      void refreshProjects();
      notify(`Saved “${toStore.name}” to this browser.`, "ok");
      return true;
    } catch (err) {
      notify(err instanceof Error ? `Save failed: ${err.message}` : "Save failed — local storage is unavailable.", "error");
      return false;
    }
  };

  const handleSave = async (): Promise<boolean> => {
    if (!active) return false;
    return saveDoc(active.doc.id);
  };

  const handleCloseRequest = (id: string) => {
    const ds = state.docs.find((d) => d.doc.id === id);
    if (!ds) return;
    if (isDirty(ds)) {
      setModal({ kind: "close", id });
      return;
    }
    dispatch({ type: "close", id });
    dropDeckOverride(id);
    notify(`Closed “${ds.doc.name}”.`, "info");
  };

  const dropDeckOverride = (id: string) => {
    setDeckOverrides((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const handleCloseDiscard = () => {
    if (modal?.kind !== "close") return;
    const ds = state.docs.find((d) => d.doc.id === modal.id);
    dispatch({ type: "close", id: modal.id });
    dropDeckOverride(modal.id);
    setModal(null);
    if (ds) notify(`Closed “${ds.doc.name}” and discarded unsaved changes.`, "info");
  };

  const handleCloseSave = async () => {
    if (modal?.kind !== "close") return;
    const id = modal.id;
    const ds = state.docs.find((d) => d.doc.id === id);
    if (!ds) {
      setModal(null);
      return;
    }
    const ok = await saveDoc(id);
    if (!ok) return;
    dispatch({ type: "close", id });
    dropDeckOverride(id);
    setModal(null);
    notify(`Saved and closed “${ds.doc.name}”.`, "ok");
  };

  const handleExportJson = () => {
    if (!active) return;
    const name = `${fileStem(active.doc.name)}.json`;
    downloadText(name, serializeDocument(active.doc), "application/json;charset=utf-8");
    notify(`Document saved as ${name}.`, "ok");
  };

  const handleImportJson = () => {
    fileInputRef.current?.click();
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const raw: unknown = JSON.parse(await readFileAsText(file));
      const parsed = parseDocument(raw, file.name.replace(/\.json$/i, "") || "Imported circuit");
      const doc: CircuitDocument = { ...parsed, id: newId("doc") };
      openDocument(doc);
      notify(`Imported “${doc.name}” from ${file.name}.`, "ok");
    } catch (err) {
      notify(err instanceof Error ? `Import failed: ${err.message}` : "Import failed — the file is not a valid document.", "error");
    }
  };

  const handleExportNetlist = () => {
    if (!active) return;
    const ext = active.doc.format === "spectre" ? "scs" : "sp";
    const name = `${fileStem(active.doc.name)}.${ext}`;
    downloadText(name, activeNetlist);
    notify(`Netlist downloaded as ${name}.`, "ok");
  };

  const handleCopyNetlist = async () => {
    if (!active) return;
    const ok = await copyText(activeNetlist);
    if (ok) notify("Netlist copied to the clipboard.", "ok");
    else notify("Clipboard access was blocked — use Export netlist instead.", "warn");
  };

  /* ----------------------------- part attributes ----------------------------- */

  const handleAttributePatch = (id: string, patch: { name?: string; value?: string }) => {
    if (!active) return;
    const { doc } = active;
    let changed = false;
    const components = doc.schematic.components.map((c) => {
      if (c.id !== id) return c;
      const next = {
        ...c,
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.value !== undefined ? { value: patch.value } : {}),
      };
      if (next.name === c.name && next.value === c.value) return c;
      changed = true;
      return next;
    });
    if (!changed) return;
    dispatch({ type: "commit", schematic: { ...doc.schematic, components } });
  };

  const openAttributes = (id: string) => {
    if (!active) return;
    const comp = active.doc.schematic.components.find((c) => c.id === id);
    if (!comp || !hasAttributeFields(comp.type)) return;
    setTool({ kind: "select" });
    setSelection({ kind: "component", id });
    setModal({ kind: "attributes", id });
  };

  /* ------------------------------ netlist editing ------------------------------ */

  const handleDeckChange = (text: string | null) => {
    if (!active) return;
    const id = active.doc.id;
    if (text === null) {
      dropDeckOverride(id);
      notify("Netlist reset to the generated deck.", "info");
      return;
    }
    setDeckOverrides((prev) => {
      const existing = prev[id];
      return { ...prev, [id]: { text, base: existing ? existing.base : displayNetlist } };
    });
  };

  const handleApplyDeck = () => {
    if (!active || !activeOverride) return;
    const result = applyDeckValues(active.doc.schematic, activeOverride.text);
    if (result.applied.length > 0) {
      dispatch({ type: "commit", schematic: result.schematic });
      // Keep the edited deck, but re-base it on the newly generated text so it
      // is not reported as stale just because the schematic just caught up.
      const { doc } = active;
      const generated = generateNetlist(result.schematic, {
        name: doc.name,
        format: doc.format,
        process: doc.process,
        header: doc.description.trim() || undefined,
      });
      const step = tranError ? "1m" : tranStep.trim();
      const stop = tranError ? "10m" : tranStop.trim();
      const base = applyTran(generated, doc.format, step, stop);
      const id = doc.id;
      setDeckOverrides((prev) => (prev[id] ? { ...prev, [id]: { text: prev[id].text, base } } : prev));
    }
    const parts: string[] = [];
    if (result.applied.length) {
      parts.push(`${result.applied.length} value${result.applied.length === 1 ? "" : "s"} applied (${result.applied.map((a) => `${a.name}=${a.value}`).join(", ")})`);
    }
    if (result.unchanged.length) parts.push(`${result.unchanged.length} unchanged`);
    if (result.unmatched.length) {
      parts.push(`${result.unmatched.length} deck element${result.unmatched.length === 1 ? " has" : "s have"} no schematic counterpart (${result.unmatched.slice(0, 5).join(", ")}${result.unmatched.length > 5 ? "…" : ""}) — kept in the edited deck only`);
    }
    if (!parts.length) {
      notify("No editable element values were found in the deck.", "warn");
      return;
    }
    notify(`Netlist values read: ${parts.join("; ")}.`, result.unmatched.length ? "warn" : "ok");
  };

  /* ------------------------------- simulation ------------------------------- */

  const handleSimulate = async () => {
    if (!active) return;
    setRightOpen(true);
    setRightTab("simulate");
    if (tranError) {
      notify(tranError, "error");
      return;
    }
    const doc = active.doc;
    if (sims[doc.id]?.status === "running") return;

    const override = deckOverrides[doc.id];
    const useEdited = !!override && doc.format === "spice";

    if (!useEdited) {
      const check = checkSchematic(doc.schematic);
      dispatch({ type: "checked", check });
      if (check.errors.length > 0) {
        setRightTab("netlist");
        notify(`Fix ${check.errors.length} circuit error${check.errors.length === 1 ? "" : "s"} before simulating — see the Netlist tab.`, "error");
        return;
      }
    }

    const step = tranStep.trim();
    const stop = tranStop.trim();
    let netlist: string;
    if (useEdited && override) {
      // An edited SPICE deck is self-contained: run its text with the testbench .tran.
      netlist = applyTran(override.text, "spice", step, stop);
    } else {
      const base = generateNetlist(doc.schematic, {
        name: doc.name,
        format: "spice",
        process: doc.process,
        header: doc.description.trim() || undefined,
      });
      netlist = applyTran(base, "spice", step, stop);
    }
    const docId = doc.id;
    const runSchematic = doc.schematic;

    setSims((prev) => ({ ...prev, [docId]: { status: "running", netlist, schematic: runSchematic } }));
    notify(`Running transient simulation${useEdited ? " of the edited netlist" : ""}: .tran ${step} ${stop}…`, "info");

    const outcome = await runSpice(netlist);
    const ranAt = Date.now();
    if (outcome.ok) {
      setSims((prev) => ({
        ...prev,
        [docId]: { status: "ok", netlist, schematic: runSchematic, ranAt, result: outcome.result },
      }));
      const traces = outcome.result.waveforms.length;
      notify(`Simulation finished — ${traces} trace${traces === 1 ? "" : "s"} across ${outcome.result.stats.steps} time steps.`, "ok");
    } else {
      setSims((prev) => ({
        ...prev,
        [docId]: { status: "error", netlist, schematic: runSchematic, ranAt, error: outcome.error },
      }));
      notify("Simulation did not run — see the Simulate tab for details.", "error");
    }
  };

  /* --------------------------- publishing & profile --------------------------- */

  const handlePublishConfirm = (input: { title: string; description: string; author: string }) => {
    if (!active) {
      setModal(null);
      return;
    }
    const who = input.author.trim() || DEFAULT_AUTHOR;
    const snapshotDoc: CircuitDocument = { ...active.doc, name: input.title, description: input.description };
    const { circuit, circuits } = publishCircuit(snapshotDoc, who);
    setPublished(circuits);
    setAuthor(saveAuthorProfile(input.author.trim()));
    setModal(null);
    notify(`Published “${circuit.title}” to the local gallery.`, "ok");
  };

  const handleProfileSave = (name: string) => {
    const saved = saveAuthorProfile(name);
    setAuthor(saved);
    setModal(null);
    notify(saved ? `Local profile set to “${saved}”.` : "Local profile cleared.", "ok");
  };

  const buildDiagnostics = (): string => {
    const lines = [
      "AttriNano Devices — Schematic Studio — diagnostic report",
      `Generated: ${new Date().toISOString()}`,
      `View: ${view} · Theme: ${theme}`,
      `User agent: ${typeof navigator !== "undefined" ? navigator.userAgent : "unknown"}`,
      `Platform: ${typeof navigator !== "undefined" ? navigator.platform : "unknown"}`,
      `Window: ${typeof window !== "undefined" ? `${window.innerWidth}×${window.innerHeight} @ ${window.devicePixelRatio || 1}x` : "unknown"}`,
      `Open tabs: ${state.docs.length}`,
    ];
    if (active) {
      const c = active.check ?? freshCheck ?? checkSchematic(active.doc.schematic);
      lines.push(
        `Active schematic: ${active.doc.name}`,
        `  parts=${active.doc.schematic.components.length} wires=${active.doc.schematic.wires.length} texts=${active.doc.schematic.texts.length}`,
        `  process=${active.doc.process} format=${active.doc.format} dirty=${isDirty(active)}`,
        `  check: ${c.ok ? "clean" : `${c.errors.length} error(s)`} · ${c.warnings.length} warning(s)`
      );
      for (const msg of c.errors) lines.push(`    error: ${msg}`);
      for (const msg of c.warnings) lines.push(`    warning: ${msg}`);
    }
    if (activeSim) {
      lines.push(
        `Simulation: ${activeSim.status}${activeSim.error ? ` — ${activeSim.error}` : ""}${
          activeSim.result ? ` · ${activeSim.result.waveforms.length} traces` : ""
        }`
      );
    }
    lines.push(`Saved projects: ${projects.length} · Published snapshots: ${published.length}`);
    try {
      lines.push(`Local storage: ${typeof localStorage !== "undefined" ? "available" : "unavailable"}`);
    } catch {
      lines.push("Local storage: blocked");
    }
    return lines.join("\n");
  };

  /* ----------------------------- keyboard shortcuts ----------------------------- */

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = isTypingTarget(e.target);
      if (e.key === "Escape") {
        if (modal) return;
        if (!typing && view === "editor") setTool({ kind: "select" });
        return;
      }
      if (e.ctrlKey || e.metaKey) {
        const k = e.key.toLowerCase();
        if (k === "s") {
          if (view !== "editor" || !active || modal) return;
          e.preventDefault();
          void saveDoc(active.doc.id);
        } else if (k === "n") {
          if (modal) return;
          e.preventDefault();
          handleNew();
        } else if (k === "enter") {
          if (view !== "editor" || !active || modal) return;
          e.preventDefault();
          void handleSimulate();
        } else if (k === "z" && !typing && view === "editor" && !modal) {
          e.preventDefault();
          if (e.shiftKey) handleRedo();
          else handleUndo();
        } else if (k === "y" && !typing && view === "editor" && !modal) {
          e.preventDefault();
          handleRedo();
        }
        return;
      }
      if (typing || e.altKey || modal || view !== "editor" || !active) return;
      const k = e.key.toLowerCase();
      if (k === "v") setTool({ kind: "select" });
      else if (k === "w") handleTool({ kind: "wire" });
      else if (k === "t") handleTool({ kind: "text" });
      else if (k === "r") handleRotate();
      else if (k === "delete" || k === "backspace") handleDelete();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /* --------------------------------- render --------------------------------- */

  const canEdit = view === "editor" && !!active;
  const hasSelection = canEdit && !!active && !!selection && selectionExists(active.doc.schematic, selection);
  const tabs = state.docs.map((d) => ({ id: d.doc.id, name: d.doc.name, dirty: isDirty(d) }));
  const closingModal = modal?.kind === "close";
  const closingDoc = closingModal ? state.docs.find((d) => d.doc.id === modal.id) ?? null : null;
  const attrComp =
    modal?.kind === "attributes" && active
      ? active.doc.schematic.components.find((c) => c.id === modal.id) ?? null
      : null;

  const tabStrip = (
    <TabStrip tabs={tabs} activeId={state.activeId} onActivate={handleActivate} onClose={handleCloseRequest} onNew={handleNew} />
  );

  const renderEditor = () => {
    if (!active) {
      return (
        <div className="editor-view">
          {tabStrip}
          <div className="editor-empty">
            <span className="editor-empty-icon">
              <Icon name="select" size={26} />
            </span>
            <h2>No open schematics</h2>
            <p>Create a blank sheet or open one of the built-in examples to start drawing.</p>
            <div className="editor-empty-actions">
              <button type="button" className="btn btn-primary" onClick={handleNew}>
                <Icon name="plus" size={14} /> New schematic
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => handleView("gallery")}>
                <Icon name="grid" size={14} /> Browse examples
              </button>
            </div>
          </div>
        </div>
      );
    }

    const check = active.check ?? freshCheck ?? checkSchematic(active.doc.schematic);

    return (
      <div className="editor-view">
        <Toolbar
          tool={tool}
          onTool={handleTool}
          onUndo={handleUndo}
          onRedo={handleRedo}
          canUndo={canUndo(active)}
          canRedo={canRedo(active)}
          onRotate={handleRotate}
          onDelete={handleDelete}
          canSelection={hasSelection}
          gridOn={gridOn}
          onToggleGrid={() => setGridOn((v) => !v)}
          libraryOpen={libraryOpen}
          onToggleLibrary={() => setLibraryOpen((v) => !v)}
          rightOpen={rightOpen}
          onToggleRight={() => setRightOpen((v) => !v)}
          onCheck={handleCheck}
          check={active.check}
        />
        {tabStrip}
        <div className="editor-body">
          {libraryOpen && <LibraryPanel tool={tool} onTool={handleTool} />}
          <main className="canvas-column" aria-label="Schematic workspace">
            <SchematicCanvas
              schematic={active.doc.schematic}
              tool={tool}
              selection={selection}
              showGrid={gridOn}
              onSelectionChange={setSelection}
              onToolChange={handleTool}
              onCommit={(next) => dispatch({ type: "commit", schematic: next })}
              onBegin={() => dispatch({ type: "begin" })}
              onLive={(next) => dispatch({ type: "live", schematic: next })}
              onEnd={() => dispatch({ type: "end" })}
              onCancelLive={() => {
                dispatch({ type: "cancelLive" });
                notify("Move cancelled.", "info");
              }}
              onMessage={(message) => notify(message, "info")}
              onInspect={() => {
                setRightOpen(true);
                setRightTab("inspect");
              }}
              onAttributes={openAttributes}
            />
          </main>
          {rightOpen && (
            <RightPanel
              doc={active.doc}
              schematic={active.doc.schematic}
              check={check}
              netlist={displayNetlist}
              deckOverride={activeOverride ? { text: activeOverride.text, stale: activeOverride.base !== displayNetlist } : null}
              onDeckChange={handleDeckChange}
              onApplyDeck={handleApplyDeck}
              tab={rightTab}
              onTab={setRightTab}
              selection={selection}
              onCommit={(next) => dispatch({ type: "commit", schematic: next })}
              onSetMeta={(patch) => dispatch({ type: "setMeta", patch })}
              onSelectComponent={(id) => {
                setTool({ kind: "select" });
                setSelection({ kind: "component", id });
              }}
              onOpenAttributes={openAttributes}
              onDeleteSelection={handleDelete}
              onRotateSelection={handleRotate}
              onCopyNetlist={() => void handleCopyNetlist()}
              onDownloadNetlist={handleExportNetlist}
              sim={activeSim}
              simulating={activeSim?.status === "running"}
              tranStep={tranStep}
              tranStop={tranStop}
              tranError={tranError}
              onTranStep={setTranStep}
              onTranStop={setTranStop}
              onSimulate={() => void handleSimulate()}
              onOpenBlock={handleOpenBlock}
              onOpenGuide={handleOpenGuide}
              onGoGallery={() => handleView("gallery")}
              onGoControls={() => handleView("controls")}
            />
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="app">
      <MenuBar
        view={view}
        onView={handleView}
        canEdit={canEdit}
        simulating={activeSim?.status === "running"}
        onSimulate={() => void handleSimulate()}
        onPublish={() => {
          if (active) setModal({ kind: "publish" });
        }}
        onProfile={() => setModal({ kind: "profile" })}
        onReportBug={() => setModal({ kind: "bug" })}
        onHelp={() => setModal({ kind: "shortcuts" })}
        author={author}
        onNew={handleNew}
        onSave={() => void handleSave()}
        onExportJson={handleExportJson}
        onImportJson={handleImportJson}
        onExportNetlist={handleExportNetlist}
        onCopyNetlist={() => void handleCopyNetlist()}
        onUndo={handleUndo}
        onRedo={handleRedo}
        canUndo={!!active && canUndo(active)}
        canRedo={!!active && canRedo(active)}
        onDelete={handleDelete}
        onRotate={handleRotate}
        canSelection={hasSelection}
        onTidy={handleTidy}
        onCheck={handleCheck}
        gridOn={gridOn}
        onToggleGrid={() => setGridOn((v) => !v)}
        libraryOpen={libraryOpen}
        onToggleLibrary={() => setLibraryOpen((v) => !v)}
        rightOpen={rightOpen}
        onToggleRight={() => setRightOpen((v) => !v)}
      />

      <div className="app-main">
        {view === "gallery" && (
          <GalleryView
            projects={projects}
            published={published}
            onOpenExample={handleOpenExample}
            onOpenPublished={handleOpenPublished}
            onOpenSaved={handleOpenSaved}
            onDeleteSaved={(id) => void handleDeleteSaved(id)}
            onDeletePublished={handleDeletePublished}
            onOpenEditor={() => handleView("editor")}
            onOpenControls={() => handleView("controls")}
            onOpenLearn={() => handleView("learn")}
            onOpenGuide={handleOpenGuide}
          />
        )}
        {view === "learn" && <LearnView onOpenExample={handleOpenExample} onOpenGuide={handleOpenGuide} />}
        {view === "guide" && (
          <GuideView
            key={guideId}
            guideId={guideId}
            onBack={() => handleView("learn")}
            onOpenExample={handleOpenExample}
            onOpenGuide={handleOpenGuide}
          />
        )}
        {view === "controls" && <DesignControlsView onOpenBlock={handleOpenBlock} />}
        {view === "editor" && renderEditor()}
      </div>

      <StatusBar
        message={status.text}
        tone={status.tone}
        docName={view === "editor" && active ? active.doc.name : null}
        dirty={view === "editor" && !!active && isDirty(active)}
        counts={view === "editor" ? counts : null}
        check={view === "editor" && active ? active.check : null}
        simText={
          view === "editor" && activeSim
            ? activeSim.status === "running"
              ? "Simulating…"
              : activeSim.status === "ok"
                ? `Sim OK · ${activeSim.result?.waveforms.length ?? 0} traces`
                : "Sim failed"
            : null
        }
        hint={
          view === "editor" && active
            ? "Double-click a part to edit · right-click for attributes and more · W wire · Ctrl+Enter Run"
            : null
        }
      />

      {modal?.kind === "publish" && active && (
        <PublishDialog doc={active.doc} author={author} onCancel={() => setModal(null)} onConfirm={handlePublishConfirm} />
      )}
      {modal?.kind === "profile" && (
        <ProfileDialog current={author} onCancel={() => setModal(null)} onSave={handleProfileSave} />
      )}
      {modal?.kind === "close" && closingDoc && (
        <ConfirmCloseDialog
          name={closingDoc.doc.name}
          onCancel={() => setModal(null)}
          onDiscard={handleCloseDiscard}
          onSave={() => void handleCloseSave()}
        />
      )}
      {modal?.kind === "shortcuts" && <ShortcutsDialog onClose={() => setModal(null)} />}
      {modal?.kind === "bug" && <BugReportDialog diagnostics={buildDiagnostics()} onClose={() => setModal(null)} />}
      {modal?.kind === "attributes" && attrComp && hasAttributeFields(attrComp.type) && (
        <AttributeEditorDialog
          comp={attrComp}
          onChange={(value) => handleAttributePatch(attrComp.id, { value })}
          onRename={(name) => handleAttributePatch(attrComp.id, { name })}
          onClose={() => setModal(null)}
        />
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        className="visually-hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => void handleImportFile(e)}
      />
    </div>
  );
};
