"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { jsPDF } from "jspdf";

type Lead = {
  id?: number;
  name: string;
  company: string;
};

type LeadsResponse = {
  leads: Lead[];
};

type PromptResponse = {
  prompts: string[];
};

type ImageVersion = {
  id: string;
  url: string;
  storagePath: string;
  createdAt: string;
  prompt: string;
  model: string;
};

type ImageProvider = "gemini" | "openai";

type BookImage = {
  id: string;
  prompt: string;
  versions: ImageVersion[];
  activeVersionId?: string;
};

type VersionRef = {
  kind: "page-version";
  pageIndex: number;
  versionId: string;
};

type ReferenceImageRef = {
  kind: "book-reference";
  referenceId: string;
};

type EditImageRef = VersionRef | ReferenceImageRef;
type EditorTool = "draw" | "eraser" | "select" | "fill" | "picker";

type SelectionBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};
type ColoringBookRecord = {
  id: string;
  lead_id: number | null;
  organization: string;
  theme_prompt?: string | null;
  style_prompt?: string | null;
  structure?: BookImage[];
  updated_at: string;
};

type WorkspaceTab = "pages" | "references" | "export";

type BookReference = {
  id: string;
  coloring_book_id: string;
  storage_path: string | null;
  public_url: string | null;
  source_type: "url" | "upload";
  source_url: string | null;
  filename: string | null;
  created_at: string;
  resolved_url: string | null;
};

const PROMPT_COUNT = 24;
const COLORING_BOOK_BORDER_COLOR = "#000000";
const COLORING_BOOK_BORDER_INSET_RATIO = 0.016;
const COLORING_BOOK_BORDER_WIDTH_RATIO = 0.006;

async function arrayBufferToBase64(buffer: ArrayBuffer): Promise<string> {
  return new Promise((resolve, reject) => {
    const blob = new Blob([buffer], { type: "application/pdf" });
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const base64 = dataUrl.split(",")[1];
      resolve(base64);
    };
    reader.onerror = () => reject(new Error("Failed to convert buffer to base64."));
    reader.readAsDataURL(blob);
  });
};

const blobToDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Failed to read image."));
    reader.readAsDataURL(blob);
  });

const drawColoringBookBorder = (
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
) => {
  const inset = Math.max(
    6,
    Math.round(Math.min(width, height) * COLORING_BOOK_BORDER_INSET_RATIO),
  );
  const lineWidth = Math.max(
    3,
    Math.round(Math.min(width, height) * COLORING_BOOK_BORDER_WIDTH_RATIO),
  );
  const strokeWidth = Math.max(1, width - inset * 2 - lineWidth);
  const strokeHeight = Math.max(1, height - inset * 2 - lineWidth);

  context.save();
  context.strokeStyle = COLORING_BOOK_BORDER_COLOR;
  context.lineWidth = lineWidth;
  context.strokeRect(
    inset + lineWidth / 2,
    inset + lineWidth / 2,
    strokeWidth,
    strokeHeight,
  );
  context.restore();
};

const drawColoringBookImage = (
  context: CanvasRenderingContext2D,
  source: CanvasImageSource,
  width: number,
  height: number,
) => {
  context.fillStyle = "white";
  context.fillRect(0, 0, width, height);
  context.drawImage(source, 0, 0, width, height);
  drawColoringBookBorder(context, width, height);
};

const svgToPngDataUrl = (svgText: string, size = 1024) =>
  new Promise<string>((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext("2d");
      if (!context) {
        reject(new Error("Canvas is not available."));
        return;
      }
      drawColoringBookImage(context, image, size, size);
      resolve(canvas.toDataURL("image/png"));
    };
    image.onerror = () => reject(new Error("Failed to render SVG."));
    const encoded = btoa(unescape(encodeURIComponent(svgText)));
    image.src = `data:image/svg+xml;base64,${encoded}`;
  });

const compressImage = (blob: Blob, size: number, quality = 0.75) =>
  new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject(new Error("Canvas not supported"));
      drawColoringBookImage(ctx, img, size, size);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => reject(new Error("Failed to load image for compression"));
    img.src = URL.createObjectURL(blob);
  });

export default function ColoringBooksPage() {
  const mockModeEnabled = process.env.NEXT_PUBLIC_MOCK_MODE === "true";
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loadingLeads, setLoadingLeads] = useState(false);
  const [leadError, setLeadError] = useState<string | null>(null);
  const [organization, setOrganization] = useState("");
  const [selectedLeadId, setSelectedLeadId] = useState<number | null>(null);
  const [themePrompt, setThemePrompt] = useState("Ett fotbollslag som spelar på förväntade och oväntade platser.");
  const [stylePrompt, setStylePrompt] = useState("Stilen är söt och mysig, svartvit linjekonst, inga färgblock eller gråskalor.");

  const [images, setImages] = useState<BookImage[]>([]);
  const [promptStatus, setPromptStatus] = useState<string | null>(null);
  const [imageStatus, setImageStatus] = useState<string | null>(null);
  const [pdfStatus, setPdfStatus] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const [generatingPrompts, setGeneratingPrompts] = useState(false);
  const [generatingImages, setGeneratingImages] = useState(false);
  const [regeneratingIndex, setRegeneratingIndex] = useState<number | null>(null);
  const [currentlyGeneratingIndex, setCurrentlyGeneratingIndex] = useState<number | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editPrompt, setEditPrompt] = useState("");
  const [editSlotOneRef, setEditSlotOneRef] = useState<EditImageRef | null>(null);
  const [editSlotTwoRef, setEditSlotTwoRef] = useState<EditImageRef | null>(null);
  const [editPickerPageIndex, setEditPickerPageIndex] = useState(0);
  const [isEditing, setIsEditing] = useState(false);
  const [isApplyingManualEdit, setIsApplyingManualEdit] = useState(false);
  const [describingImage, setDescribingImage] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingPreviewPdf, setExportingPreviewPdf] = useState(false);

  const [savingBook, setSavingBook] = useState(false);
  const [saveStatus, setSaveStatus] = useState<string | null>(null);
  const [showSavedFeedback, setShowSavedFeedback] = useState(false);

  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [downloadFilename, setDownloadFilename] = useState<string | null>(null);
  const [supabasePdfUrl, setSupabasePdfUrl] = useState<string | null>(null);
  const [imageProvider, setImageProvider] = useState<ImageProvider>("gemini");
  const [editorTool, setEditorTool] = useState<EditorTool>("draw");
  const [selectionBox, setSelectionBox] = useState<SelectionBox | null>(null);
  const [draftSelectionBox, setDraftSelectionBox] = useState<SelectionBox | null>(null);
  const [isPointerDownOnEditor, setIsPointerDownOnEditor] = useState(false);
  const [editorStrokeWidth, setEditorStrokeWidth] = useState(6);
  const [activeColor, setActiveColor] = useState("#111827");
  const [fillTolerance, setFillTolerance] = useState(20);
  const [closureSensitivity, setClosureSensitivity] = useState(4);
  const [edgeBleed, setEdgeBleed] = useState(1);
  const [availableColors, setAvailableColors] = useState<string[]>([]);
  const [isEditorHovered, setIsEditorHovered] = useState(false);
  const [isAltColorPickerActive, setIsAltColorPickerActive] = useState(false);
  const [brushSizePreviewPoint, setBrushSizePreviewPoint] = useState<{ x: number; y: number } | null>(null);
  const editorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const editorCursorRef = useRef<HTMLDivElement | null>(null);
  const pointerPositionRef = useRef<{ x: number; y: number } | null>(null);
  const movingSelectionRef = useRef<ImageData | null>(null);
  const moveBaseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const selectionOffsetRef = useRef<{ x: number; y: number } | null>(null);
  const selectionSourceRef = useRef<SelectionBox | null>(null);
  const isMovingSelectionRef = useRef(false);
  const editorUndoStackRef = useRef<ImageData[]>([]);
  const editorRedoStackRef = useRef<ImageData[]>([]);
  const colorSamplerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const manualCanvasResetTokenRef = useRef(0);
  const handleUndoManualEditRef = useRef<() => boolean>(() => false);
  const handleRedoManualEditRef = useRef<() => boolean>(() => false);
  const handleManualEditSaveRef = useRef<(saveBookAfter?: boolean) => Promise<void>>(async () => { });
  const saveBookWithStructureRef = useRef<(structureOverride?: BookImage[]) => Promise<void>>(async () => { });
  const handleSaveBookRef = useRef<() => Promise<void>>(async () => { });
  const imagesRef = useRef<BookImage[]>([]);
  const manualEditSavePromiseRef = useRef<Promise<void> | null>(null);
  const shouldSaveBookAfterManualEditRef = useRef(false);
  const [bookId, setBookId] = useState(() => {
    if (typeof window === "undefined") return "";
    const params = new URLSearchParams(window.location.search);
    return (
      params.get("id") ||
      localStorage.getItem("lastWorkedOnBookId") ||
      globalThis.crypto?.randomUUID?.() ||
      `book-${Date.now()}`
    );
  });

  const [existingBooks, setExistingBooks] = useState<ColoringBookRecord[]>([]);
  const [loadingBooks, setLoadingBooks] = useState(false);
  const [isBookSaved, setIsBookSaved] = useState(false);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("pages");
  const [references, setReferences] = useState<BookReference[]>([]);
  const [loadingReferences, setLoadingReferences] = useState(false);
  const [referenceStatus, setReferenceStatus] = useState<string | null>(null);
  const [referenceUrlInput, setReferenceUrlInput] = useState("");
  const [addingReferenceUrls, setAddingReferenceUrls] = useState(false);
  const [uploadingReferences, setUploadingReferences] = useState(false);

  // Save last worked on book ID
  useEffect(() => {
    if (bookId) {
      localStorage.setItem("lastWorkedOnBookId", bookId);
    }
  }, [bookId]);

  // Auto-load last worked on book or from URL param
  useEffect(() => {
    const loadInitialBook = async () => {
      if (!bookId) return;
      try {
        const res = await fetch(`/api/coloring-books?id=${bookId}`);
        const payload = await res.json();
        if (res.ok && payload.books?.length > 0) {
          handleSelectBook(payload.books[0]);
        }
      } catch (err) {
        console.error("Failed to load initial book", err);
      }
    };
    void loadInitialBook();
  }, [bookId]);

  useEffect(() => {
    const syncFromLocation = () => {
      const params = new URLSearchParams(window.location.search);
      const leadIdParam = params.get("leadId");
      const companyParam = params.get("company");
      if (leadIdParam && !Number.isNaN(Number(leadIdParam))) {
        setSelectedLeadId(Number(leadIdParam));
      }
      if (companyParam) {
        setOrganization(companyParam);
      }
    };

    syncFromLocation();
    window.addEventListener("popstate", syncFromLocation);
    return () => window.removeEventListener("popstate", syncFromLocation);
  }, []);


  useEffect(() => {
    const loadLeads = async () => {
      setLoadingLeads(true);
      setLeadError(null);
      try {
        const res = await fetch("/api/leads");
        const payload = (await res.json()) as LeadsResponse;
        if (!res.ok) {
          throw new Error(
            (payload as { error?: string })?.error || "Failed to load leads."
          );
        }
        setLeads(payload.leads || []);
      } catch (err) {
        setLeadError(err instanceof Error ? err.message : "Failed to load.");
      } finally {
        setLoadingLeads(false);
      }
    };
    void loadLeads();
  }, []);

  useEffect(() => {
    if (!selectedLeadId || !leads.length) {
      return;
    }
    const lead = leads.find((item) => item.id === selectedLeadId);
    if (lead?.company) {
      setOrganization(lead.company);
    }
  }, [leads, selectedLeadId]);

  const loadExistingBooks = useCallback(async (criteria: { organization?: string; leadId?: number }) => {
    if (!criteria.organization && !criteria.leadId) return;
    setLoadingBooks(true);
    try {
      const params = new URLSearchParams();
      if (criteria.leadId) params.append("leadId", criteria.leadId.toString());
      if (criteria.organization) params.append("organization", criteria.organization);

      const res = await fetch(`/api/coloring-books?${params.toString()}`);
      const payload = await res.json();
      if (res.ok) {
        setExistingBooks(payload.books || []);
      }
    } catch (err) {
      console.error("Failed to load books", err);
    } finally {
      setLoadingBooks(false);
    }
  }, []);

  useEffect(() => {
    if (organization || selectedLeadId) {
      void loadExistingBooks({ organization, leadId: selectedLeadId ?? undefined });
    }
  }, [organization, selectedLeadId, loadExistingBooks]);

  const handleSelectBook = (book: ColoringBookRecord) => {
    setBookId(book.id);
    setIsBookSaved(true);
    setOrganization(book.organization);
    setSelectedLeadId(book.lead_id);
    setThemePrompt(book.theme_prompt || "");
    setStylePrompt(book.style_prompt || "");
    const structure = Array.isArray(book.structure) ? book.structure : [];
    setImages(structure);
    setSelectedImageId(structure[0]?.id || null);
    setSaveStatus(`Loaded book: ${new Date(book.updated_at).toLocaleString()}`);
  };

  const handleDeleteVersion = (imageIndex: number, versionId: string) => {
    setImages((prev) =>
      prev.map((item, idx) => {
        if (idx !== imageIndex) return item;
        const remainingVersions = item.versions.filter((v) => v.id !== versionId);
        let newActiveId = item.activeVersionId;
        if (newActiveId === versionId) {
          // Fallback to latest remaining version
          newActiveId = remainingVersions[remainingVersions.length - 1]?.id ?? undefined;
        }
        return {
          ...item,
          versions: remainingVersions,
          activeVersionId: newActiveId,
        };
      })
    );
  };



  const companyOptions = useMemo(() => {
    const normalized = leads
      .map((lead) => ({
        id: lead.id,
        company: lead.company?.trim() || "",
      }))
      .filter((lead) => lead.company);

    const uniqueMap = new Map<string, { id?: number; company: string }>();
    normalized.forEach((lead) => {
      if (!uniqueMap.has(lead.company)) {
        uniqueMap.set(lead.company, { id: lead.id, company: lead.company });
      }
    });

    return Array.from(uniqueMap.values());
  }, [leads]);

  const handleGeneratePrompts = async () => {
    if (!organization.trim()) {
      setPromptStatus("Select or type an organization first.");
      return;
    }
    if (!themePrompt.trim()) {
      setPromptStatus("Add a theme instruction to generate prompts.");
      return;
    }

    setGeneratingPrompts(true);
    setPromptStatus(null);
    setImages([]);
    setSelectedImageId(null);
    try {
      const res = await fetch("/api/coloring-books/prompts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          themePrompt,
          organization,
        }),


      });
      const payload = (await res.json()) as PromptResponse;
      if (!res.ok) {
        throw new Error(
          (payload as { error?: string })?.error ||
          "Failed to generate prompts."
        );
      }
      const nextPrompts = (payload.prompts || []).slice(0, PROMPT_COUNT);
      const nextImages = nextPrompts.map((prompt) => ({
        id: globalThis.crypto?.randomUUID?.() || `img-${Date.now()}`,
        prompt,
        versions: [],
      }));
      setImages(nextImages);
      setSelectedImageId(nextImages[0]?.id ?? null);
      setPromptStatus("Prompts ready. You can reorder before generating.");
    } catch (err) {
      setPromptStatus(
        err instanceof Error ? err.message : "Prompt generation failed."
      );
    } finally {
      setGeneratingPrompts(false);
    }
  };

  const updateImageVersion = (index: number, version: ImageVersion) => {
    setImages((prev) => appendVersionToImages(prev, index, version));
  };

  const generateImageForIndex = async (index: number) => {
    const item = images[index];
    if (!item) {
      return;
    }
    const response = await fetch("/api/coloring-books/images", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bookId,
        prompt: item.prompt,
        stylePrompt,
        organization,
        index,
        provider: imageProvider,
      }),

    });


    const payload = (await response.json()) as {
      imageUrl?: string;
      storagePath?: string;
      createdAt?: string;
      prompt?: string;
      model?: string;
      error?: string;
    };
    if (!response.ok || !payload.imageUrl || !payload.storagePath) {
      throw new Error(payload?.error || "Failed to generate image.");
    }
    updateImageVersion(index, {
      id: globalThis.crypto?.randomUUID?.() || `ver-${Date.now()}`,
      url: payload.imageUrl,
      storagePath: payload.storagePath,
      createdAt: payload.createdAt || new Date().toISOString(),
      prompt: payload.prompt || item.prompt,
      model: payload.model || "nano-banana",
    });
  };

  const handleGenerateAllImages = async () => {
    if (images.length !== PROMPT_COUNT) {
      setImageStatus("Generate prompts first so you have 24 pages.");
      return;
    }
    setGeneratingImages(true);
    setImageStatus(null);
    try {
      for (let index = 0; index < images.length; index += 1) {
        setCurrentlyGeneratingIndex(index);
        setImageStatus(`Generating image ${index + 1} of ${images.length}...`);
        await generateImageForIndex(index);
      }
      setImageStatus("All 24 images generated and stored in Supabase.");
    } catch (err) {
      setImageStatus(
        err instanceof Error ? err.message : "Image generation failed."
      );
    } finally {
      setGeneratingImages(false);
      setCurrentlyGeneratingIndex(null);
    }
  };


  const handlePromptChange = (index: number, value: string) => {
    setImages((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, prompt: value } : item))
    );
  };

  const handleRegenerate = async (index: number) => {
    setImageStatus(null);
    setRegeneratingIndex(index);
    try {
      await generateImageForIndex(index);
      setImageStatus(`Generated new version for page ${index + 1}.`);
    } catch (err) {
      setImageStatus(
        err instanceof Error ? err.message : "Image generation failed."
      );
    } finally {
      setRegeneratingIndex(null);
    }
  };

  const resolveEditImageRef = (ref: EditImageRef | null) => {
    if (!ref) return null;
    if (ref.kind === "book-reference") {
      const reference = references.find((item) => item.id === ref.referenceId);
      if (!reference || !reference.storage_path) return null;
      return {
        kind: "book-reference" as const,
        reference,
      };
    }

    const page = images[ref.pageIndex];
    if (!page) return null;
    const versionIndex = page.versions.findIndex((version) => version.id === ref.versionId);
    if (versionIndex === -1) return null;
    return {
      kind: "page-version" as const,
      page,
      pageIndex: ref.pageIndex,
      version: page.versions[versionIndex],
      versionIndex,
    };
  };

  const editImageRefLabel = (ref: EditImageRef | null) => {
    const resolved = resolveEditImageRef(ref);
    if (!resolved) return "Not selected";
    if (resolved.kind === "book-reference") {
      return `Reference / ${resolved.reference.filename || resolved.reference.id}`;
    }
    return `P${resolved.pageIndex + 1} / V${resolved.versionIndex + 1}`;
  };

  const assignEditSlot = (slot: 1 | 2, pageIndex: number, versionId: string) => {
    const selectedRef: VersionRef = { kind: "page-version", pageIndex, versionId };
    if (slot === 1) {
      setEditSlotOneRef(selectedRef);
      return;
    }
    setEditSlotTwoRef(selectedRef);
  };

  const assignEditReferenceSlot = (slot: 1 | 2, referenceId: string) => {
    const selectedRef: ReferenceImageRef = { kind: "book-reference", referenceId };
    if (slot === 1) {
      setEditSlotOneRef(selectedRef);
      return;
    }
    setEditSlotTwoRef(selectedRef);
  };

  const handleEditSubmit = async () => {
    const selectedIndex = images.findIndex((item) => item.id === selectedImageId);
    if (regeneratingIndex !== null || !editPrompt.trim() || selectedIndex === -1) return;
    const baseSelection = resolveEditImageRef(editSlotOneRef);
    if (!baseSelection) {
      setImageStatus("Generate an image first before editing.");
      return;
    }

    const referenceSelection = resolveEditImageRef(editSlotTwoRef);
    const referenceVersion =
      referenceSelection &&
      !(
        referenceSelection.kind === "page-version" &&
        baseSelection.kind === "page-version" &&
        referenceSelection.pageIndex === baseSelection.pageIndex &&
        referenceSelection.version.id === baseSelection.version.id
      )
        ? (
          referenceSelection.kind === "page-version"
            ? referenceSelection.version
            : { storagePath: referenceSelection.reference.storage_path }
        )
        : undefined;

    const baseStoragePath =
      baseSelection.kind === "page-version"
        ? baseSelection.version.storagePath
        : baseSelection.reference.storage_path;

    if (!baseStoragePath) {
      setImageStatus("Selected base image is missing a stored file.");
      return;
    }

    setIsEditing(true);
    setImageStatus(null);
    setRegeneratingIndex(selectedIndex);
    setEditModalOpen(false);

    try {
      const response = await fetch("/api/coloring-books/images/edit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookId,
          index: selectedIndex,
          prompt: editPrompt,
          baseStoragePath,
          referenceStoragePath: referenceVersion?.storagePath,
          provider: imageProvider,
        }),
      });

      const payload = await response.json();
      if (!response.ok || !payload.imageUrl || !payload.storagePath) {
        throw new Error(payload?.error || "Failed to edit image.");
      }

      updateImageVersion(selectedIndex, {
        id: globalThis.crypto?.randomUUID?.() || `ver-${Date.now()}`,
        url: payload.imageUrl,
        storagePath: payload.storagePath,
        createdAt: payload.createdAt || new Date().toISOString(),
        prompt: payload.prompt || `[Edit: ${editPrompt}]`,
        model: payload.model || "gemini-edit",
      });

      setImageStatus(`Edited version created for page ${selectedIndex + 1}.`);
      setEditPrompt("");
      setEditSlotOneRef(null);
      setEditSlotTwoRef(null);
    } catch (err) {
      setImageStatus(err instanceof Error ? err.message : "Edit failed.");
    } finally {
      setRegeneratingIndex(null);
      setIsEditing(false);
    }
  };



  const handleUploadImage = async (index: number, file: File) => {
    const item = images[index];
    if (!item) {
      return;
    }
    setUploadingImage(true);
    setImageStatus(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("bookId", bookId);
      formData.append("index", index.toString());
      formData.append("prompt", item.prompt);

      const res = await fetch("/api/coloring-books/upload", {
        method: "POST",
        body: formData,
      });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload.error || "Upload failed.");
      }

      let imageUrl = payload.imageUrl;
      if (mockModeEnabled) {
        imageUrl = (await blobToDataUrl(file)) as string;
      }

      updateImageVersion(index, {
        id: globalThis.crypto?.randomUUID?.() || `ver-${Date.now()}`,
        url: imageUrl,
        storagePath: payload.storagePath,
        createdAt: payload.createdAt || new Date().toISOString(),
        prompt: payload.prompt || item.prompt,
        model: "upload",
      });
      setImageStatus(`Uploaded image for page ${index + 1}.`);
    } catch (err) {
      setImageStatus(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploadingImage(false);
    }
  };

  const handleDescribeImage = async (index: number) => {
    const item = images[index];
    const activeVersion = item?.versions.find(v => v.id === item.activeVersionId);
    if (!activeVersion) return;

    setDescribingImage(true);
    setImageStatus(null);
    try {
      const res = await fetch("/api/coloring-books/images/describe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageUrl: activeVersion.url }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || "Failed to describe image.");

      if (payload.prompt) {
        handlePromptChange(index, payload.prompt);
        setImageStatus("Prompt updated from image content.");
      }
    } catch (err) {
      setImageStatus(err instanceof Error ? err.message : "Describe failed.");
    } finally {
      setDescribingImage(false);
    }
  };


  const handleDragStart = (index: number) => {
    setDragIndex(index);
  };

  const handleDrop = (index: number) => {
    if (dragIndex === null || dragIndex === index) {
      setDragIndex(null);
      return;
    }
    setImages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(dragIndex, 1);
      next.splice(index, 0, moved);
      return next;
    });
    setDragIndex(null);
  };

  const selectedIndex = useMemo(() => {
    if (!selectedImageId) {
      return 0;
    }
    const index = images.findIndex((item) => item.id === selectedImageId);
    return index >= 0 ? index : 0;
  }, [images, selectedImageId]);

  const selectedPage = images[selectedIndex] || null;
  const selectedActiveVersion =
    selectedPage?.versions.find((version) => version.id === selectedPage.activeVersionId) ||
    selectedPage?.versions[0] ||
    null;
  const selectedActiveVersionUrl = selectedActiveVersion?.url || null;
  const selectedActiveVersionKey = selectedActiveVersion
    ? `${selectedPage?.id || "page"}:${selectedActiveVersion.id}:${selectedActiveVersion.url}`
    : null;

  const appendVersionToImages = useCallback(
    (currentImages: BookImage[], index: number, version: ImageVersion) =>
      currentImages.map((item, idx) =>
        idx === index
          ? {
            ...item,
            versions: [...item.versions, version],
            activeVersionId: version.id,
          }
          : item
      ),
    []
  );

  useEffect(() => {
    imagesRef.current = images;
  }, [images]);

  useEffect(() => {
    const syncAltPickerState = (event: KeyboardEvent) => {
      setIsAltColorPickerActive(event.altKey);
    };
    const handleBlur = () => setIsAltColorPickerActive(false);

    window.addEventListener("keydown", syncAltPickerState);
    window.addEventListener("keyup", syncAltPickerState);
    window.addEventListener("blur", handleBlur);
    return () => {
      window.removeEventListener("keydown", syncAltPickerState);
      window.removeEventListener("keyup", syncAltPickerState);
      window.removeEventListener("blur", handleBlur);
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't navigate if the user is typing in an input or textarea or if modal is open
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target as HTMLElement).isContentEditable ||
        editModalOpen
      ) {
        return;
      }

      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "z") {
        const didUndo = handleUndoManualEditRef.current();
        if (didUndo) {
          e.preventDefault();
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "z") {
        const didRedo = handleRedoManualEditRef.current();
        if (didRedo) {
          e.preventDefault();
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        const item = images[selectedIndex];
        const activeVersion =
          item?.versions.find((version) => version.id === item.activeVersionId) ||
          item?.versions[0];

        if (activeVersion && editorCanvasRef.current) {
          void handleManualEditSaveRef.current(true);
          return;
        }

        void handleSaveBookRef.current();
        return;
      }

      if (e.key === "ArrowUp") {
        e.preventDefault();
        const prevIndex = Math.max(0, selectedIndex - 1);
        if (images[prevIndex]) {
          setSelectedImageId(images[prevIndex].id);
        }
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        const nextIndex = Math.min(images.length - 1, selectedIndex + 1);
        if (images[nextIndex]) {
          setSelectedImageId(images[nextIndex].id);
        }
      } else if (e.key === "ArrowLeft") {
        const item = images[selectedIndex];
        if (item && item.versions.length > 1) {
          e.preventDefault();
          const activeIndex = item.versions.findIndex(v => v.id === item.activeVersionId);
          const newIndex = Math.max(0, activeIndex - 1);
          const newVersion = item.versions[newIndex];
          if (newVersion && newVersion.id !== item.activeVersionId) {
            setImages(prev => prev.map((entry, idx) =>
              idx === selectedIndex ? { ...entry, activeVersionId: newVersion.id } : entry
            ));
          }
        }
      } else if (e.key === "ArrowRight") {
        const item = images[selectedIndex];
        if (item && item.versions.length > 1) {
          e.preventDefault();
          const activeIndex = item.versions.findIndex(v => v.id === item.activeVersionId);
          const newIndex = Math.min(item.versions.length - 1, activeIndex + 1);
          const newVersion = item.versions[newIndex];
          if (newVersion && newVersion.id !== item.activeVersionId) {
            setImages(prev => prev.map((entry, idx) =>
              idx === selectedIndex ? { ...entry, activeVersionId: newVersion.id } : entry
            ));
          }
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [images, selectedIndex, editModalOpen, isApplyingManualEdit]);

  // Scroll current image card into view when navigating
  useEffect(() => {
    if (selectedImageId) {
      const element = document.getElementById(`page-card-${selectedImageId}`);
      if (element) {
        element.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }
  }, [selectedImageId]);

  const rgbToHex = (r: number, g: number, b: number) =>
    `#${[r, g, b].map((value) => value.toString(16).padStart(2, "0")).join("")}`;

  const editorCursorDiameter = Math.max(
    1,
    ((editorCanvasRef.current?.clientWidth || 0) / 1024) * editorStrokeWidth
  );

  const positionEditorCursor = useCallback((point: { x: number; y: number } | null) => {
    const canvas = editorCanvasRef.current;
    const cursor = editorCursorRef.current;
    if (!canvas || !cursor || !point) return;

    cursor.style.left = `${(point.x / canvas.width) * 100}%`;
    cursor.style.top = `${(point.y / canvas.height) * 100}%`;
  }, []);

  const updateBrushSizePreview = (event: ReactPointerEvent<HTMLInputElement>) => {
    setBrushSizePreviewPoint({ x: event.clientX, y: event.clientY });
  };

  const hideBrushSizePreview = () => {
    setBrushSizePreviewPoint(null);
  };

  const pushEditorUndoSnapshot = useCallback(() => {
    const canvas = editorCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;

    const snapshot = ctx.getImageData(0, 0, canvas.width, canvas.height);
    editorUndoStackRef.current.push(snapshot);
    if (editorUndoStackRef.current.length > 20) {
      editorUndoStackRef.current.shift();
    }
    editorRedoStackRef.current = [];
  }, []);

  const pickColorAtCanvasPoint = useCallback((x: number, y: number) => {
    const canvas = editorCanvasRef.current;
    if (!canvas) return null;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;

    const safeX = Math.max(0, Math.min(canvas.width - 1, Math.floor(x)));
    const safeY = Math.max(0, Math.min(canvas.height - 1, Math.floor(y)));
    const { data } = ctx.getImageData(safeX, safeY, 1, 1);
    return rgbToHex(data[0], data[1], data[2]);
  }, []);

  const sampleColorFromImageElement = useCallback((image: HTMLImageElement, clientX: number, clientY: number) => {
    const rect = image.getBoundingClientRect();
    if (!rect.width || !rect.height || !image.naturalWidth || !image.naturalHeight) {
      throw new Error("Image is not ready for color sampling.");
    }

    const offsetX = clientX - rect.left;
    const offsetY = clientY - rect.top;
    const imageRatio = image.naturalWidth / image.naturalHeight;
    const rectRatio = rect.width / rect.height;

    let sourceX = 0;
    let sourceY = 0;

    if (imageRatio > rectRatio) {
      const scale = image.naturalHeight / rect.height;
      const renderedWidth = rect.height * imageRatio;
      const horizontalCrop = (renderedWidth - rect.width) / 2;
      sourceX = (offsetX + horizontalCrop) * scale;
      sourceY = offsetY * scale;
    } else {
      const scale = image.naturalWidth / rect.width;
      const renderedHeight = rect.width / imageRatio;
      const verticalCrop = (renderedHeight - rect.height) / 2;
      sourceX = offsetX * scale;
      sourceY = (offsetY + verticalCrop) * scale;
    }

    const sampleCanvas =
      colorSamplerCanvasRef.current || document.createElement("canvas");
    sampleCanvas.width = 1;
    sampleCanvas.height = 1;
    colorSamplerCanvasRef.current = sampleCanvas;
    const sampleContext = sampleCanvas.getContext("2d", { willReadFrequently: true });
    if (!sampleContext) {
      throw new Error("Canvas is not available.");
    }

    sampleContext.clearRect(0, 0, 1, 1);
    sampleContext.drawImage(
      image,
      Math.max(0, Math.min(image.naturalWidth - 1, Math.floor(sourceX))),
      Math.max(0, Math.min(image.naturalHeight - 1, Math.floor(sourceY))),
      1,
      1,
      0,
      0,
      1,
      1
    );
    const { data } = sampleContext.getImageData(0, 0, 1, 1);
    return rgbToHex(data[0], data[1], data[2]);
  }, []);

  const handleSampleColorFromImageClick = useCallback((event: ReactMouseEvent<HTMLImageElement>) => {
    const isSamplingColor = editorTool === "picker" || event.altKey;
    if (!isSamplingColor) return;

    event.preventDefault();
    event.stopPropagation();

    try {
      const nextColor = sampleColorFromImageElement(
        event.currentTarget,
        event.clientX,
        event.clientY
      );
      setActiveColor(nextColor);
      setImageStatus(`Picked color ${nextColor}.`);
    } catch (err) {
      setImageStatus(
        err instanceof Error ? err.message : "Failed to sample color from image."
      );
    }
  }, [editorTool, sampleColorFromImageElement]);

  const openScreenColorPicker = useCallback(async () => {
    if (typeof window === "undefined" || !("EyeDropper" in window)) {
      setImageStatus("Screen color picker is not supported in this browser.");
      return;
    }

    const eyeDropper = new (window as Window & { EyeDropper: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper();

    try {
      const result = await eyeDropper.open();
      setActiveColor(result.sRGBHex);
      setImageStatus(`Picked color ${result.sRGBHex}.`);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setImageStatus(err instanceof Error ? err.message : "Failed to pick a color from the screen.");
    }
  }, []);

  const handleActiveColorInput = useCallback((nextColor: string) => {
    setActiveColor(nextColor);
  }, []);

  const refreshAvailableColors = useCallback(() => {
    const canvas = editorCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const counts = new Map<string, number>();
    const step = 4 * 8;

    for (let i = 0; i < data.length; i += step) {
      const alpha = data[i + 3];
      if (alpha < 10) continue;
      const r = Math.round(data[i] / 16) * 16;
      const g = Math.round(data[i + 1] / 16) * 16;
      const b = Math.round(data[i + 2] / 16) * 16;
      const key = rgbToHex(Math.min(255, r), Math.min(255, g), Math.min(255, b));
      counts.set(key, (counts.get(key) || 0) + 1);
    }

    const nextColors = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([color]) => color);

    setAvailableColors(nextColors.length ? nextColors : ["#111827", "#ffffff"]);
  }, []);

  const floodFillAtPoint = useCallback((startX: number, startY: number) => {
    const canvas = editorCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    const imageData = ctx.getImageData(0, 0, width, height);
    const pixels = imageData.data;
    const sourcePixels = new Uint8ClampedArray(pixels);
    const startOffset = (Math.floor(startY) * width + Math.floor(startX)) * 4;

    const target = {
      r: sourcePixels[startOffset],
      g: sourcePixels[startOffset + 1],
      b: sourcePixels[startOffset + 2],
      a: sourcePixels[startOffset + 3],
    };
    const targetBrightness = (target.r + target.g + target.b) / 3;
    const targetIsDarkRegion = targetBrightness < 120;
    const effectiveFillTolerance = fillTolerance + (targetIsDarkRegion ? 16 : 0);

    const fillRgb = {
      r: Number.parseInt(activeColor.slice(1, 3), 16),
      g: Number.parseInt(activeColor.slice(3, 5), 16),
      b: Number.parseInt(activeColor.slice(5, 7), 16),
    };

    if (
      Math.abs(target.r - fillRgb.r) +
      Math.abs(target.g - fillRgb.g) +
      Math.abs(target.b - fillRgb.b) < 6
    ) {
      return;
    }

    const visited = new Uint8Array(width * height);
    const queue = new Uint32Array(width * height * 2);
    const filled = new Uint8Array(width * height);
    let head = 0;
    let tail = 0;

    const isBoundaryPixel = (x: number, y: number) => {
      const index = (y * width + x) * 4;
      const brightness =
        (sourcePixels[index] + sourcePixels[index + 1] + sourcePixels[index + 2]) / 3;
      if (!targetIsDarkRegion && brightness < 70) return true;
      if (closureSensitivity <= 0) return false;

      let darkNeighbors = 0;
      for (let ny = y - 1; ny <= y + 1; ny += 1) {
        for (let nx = x - 1; nx <= x + 1; nx += 1) {
          if (nx < 0 || ny < 0 || nx >= width || ny >= height || (nx === x && ny === y)) {
            continue;
          }
          const nIndex = (ny * width + nx) * 4;
          const nBrightness =
            (sourcePixels[nIndex] + sourcePixels[nIndex + 1] + sourcePixels[nIndex + 2]) / 3;
          if (nBrightness < (targetIsDarkRegion ? 28 : 80)) darkNeighbors += 1;
        }
      }

      if (targetIsDarkRegion) {
        return darkNeighbors >= Math.max(6, 10 - closureSensitivity);
      }
      return darkNeighbors >= Math.max(1, 9 - closureSensitivity);
    };

    const withinTolerance = (offset: number) => {
      const dr = Math.abs(sourcePixels[offset] - target.r);
      const dg = Math.abs(sourcePixels[offset + 1] - target.g);
      const db = Math.abs(sourcePixels[offset + 2] - target.b);
      const da = Math.abs(sourcePixels[offset + 3] - target.a);
      return dr + dg + db + da <= effectiveFillTolerance * 4;
    };

    queue[tail++] = Math.floor(startX);
    queue[tail++] = Math.floor(startY);

    while (head < tail) {
      const x = queue[head++];
      const y = queue[head++];
      if (x >= width || y >= height) continue;
      const position = y * width + x;
      if (visited[position]) continue;
      visited[position] = 1;

      const offset = position * 4;
      if (!withinTolerance(offset) || isBoundaryPixel(x, y)) continue;

      pixels[offset] = fillRgb.r;
      pixels[offset + 1] = fillRgb.g;
      pixels[offset + 2] = fillRgb.b;
      pixels[offset + 3] = 255;
      filled[position] = 1;

      if (x > 0) {
        queue[tail++] = x - 1;
        queue[tail++] = y;
      }
      if (x + 1 < width) {
        queue[tail++] = x + 1;
        queue[tail++] = y;
      }
      if (y > 0) {
        queue[tail++] = x;
        queue[tail++] = y - 1;
      }
      if (y + 1 < height) {
        queue[tail++] = x;
        queue[tail++] = y + 1;
      }
    }

    if (edgeBleed > 0) {
      const originalPixels = sourcePixels;
      for (let pass = 0; pass < edgeBleed; pass += 1) {
        const nextFilled = new Uint8Array(filled);
        for (let y = 1; y < height - 1; y += 1) {
          for (let x = 1; x < width - 1; x += 1) {
            const position = y * width + x;
            if (filled[position]) continue;

            const offset = position * 4;
            const brightness =
              (originalPixels[offset] +
                originalPixels[offset + 1] +
                originalPixels[offset + 2]) /
              3;

            if (brightness < 45) continue;

            const hasFilledNeighbor =
              filled[position - 1] ||
              filled[position + 1] ||
              filled[position - width] ||
              filled[position + width];

            if (!hasFilledNeighbor) continue;

            pixels[offset] = fillRgb.r;
            pixels[offset + 1] = fillRgb.g;
            pixels[offset + 2] = fillRgb.b;
            pixels[offset + 3] = 255;
            nextFilled[position] = 1;
          }
        }
        filled.set(nextFilled);
      }
    }

    ctx.putImageData(imageData, 0, 0);
    refreshAvailableColors();
  }, [activeColor, closureSensitivity, edgeBleed, fillTolerance, refreshAvailableColors]);

  const getCanvasPoint = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = editorCanvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((event.clientY - rect.top) / rect.height) * canvas.height;
    return { x, y };
  };

  const normalizeSelection = (from: { x: number; y: number }, to: { x: number; y: number }): SelectionBox => ({
    x: Math.min(from.x, to.x),
    y: Math.min(from.y, to.y),
    width: Math.abs(to.x - from.x),
    height: Math.abs(to.y - from.y),
  });

  const renderCanvasWithSelection = useCallback((box: SelectionBox | null, draft?: SelectionBox | null) => {
    const canvas = editorCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const activeBox = draft || box;
    if (!activeBox || activeBox.width < 1 || activeBox.height < 1) return;

    ctx.save();
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 6]);
    ctx.strokeRect(activeBox.x, activeBox.y, activeBox.width, activeBox.height);
    ctx.restore();
  }, []);

  const handleEditorPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = editorCanvasRef.current;
    const point = getCanvasPoint(event);
    if (!canvas || !point) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    positionEditorCursor(point);
    setIsPointerDownOnEditor(true);
    canvas.setPointerCapture(event.pointerId);

    if (editorTool === "picker" || event.altKey) {
      const nextColor = pickColorAtCanvasPoint(point.x, point.y);
      if (nextColor) {
        setActiveColor(nextColor);
        setImageStatus(`Picked color ${nextColor}.`);
      }
      if (canvas.hasPointerCapture(event.pointerId)) {
        canvas.releasePointerCapture(event.pointerId);
      }
      setIsPointerDownOnEditor(false);
      return;
    }

    if (editorTool === "fill") {
      pushEditorUndoSnapshot();
      floodFillAtPoint(point.x, point.y);
      if (canvas.hasPointerCapture(event.pointerId)) {
        canvas.releasePointerCapture(event.pointerId);
      }
      setIsPointerDownOnEditor(false);
      return;
    }

    if (editorTool === "draw" || editorTool === "eraser") {
      pushEditorUndoSnapshot();
      pointerPositionRef.current = point;
      ctx.save();
      ctx.beginPath();
      ctx.arc(point.x, point.y, Math.max(1, editorStrokeWidth / 2), 0, Math.PI * 2);
      ctx.fillStyle = editorTool === "eraser" ? "#ffffff" : activeColor;
      ctx.fill();
      ctx.restore();
      refreshAvailableColors();
      return;
    }

    if (!selectionBox) {
      pointerPositionRef.current = point;
      setDraftSelectionBox({ x: point.x, y: point.y, width: 0, height: 0 });
      return;
    }

    const insideSelection =
      point.x >= selectionBox.x &&
      point.x <= selectionBox.x + selectionBox.width &&
      point.y >= selectionBox.y &&
      point.y <= selectionBox.y + selectionBox.height;

    if (insideSelection) {
      pushEditorUndoSnapshot();
      isMovingSelectionRef.current = true;
      selectionSourceRef.current = selectionBox;
      selectionOffsetRef.current = { x: point.x - selectionBox.x, y: point.y - selectionBox.y };
      movingSelectionRef.current = ctx.getImageData(
        selectionBox.x,
        selectionBox.y,
        selectionBox.width,
        selectionBox.height
      );
      const base = document.createElement("canvas");
      base.width = canvas.width;
      base.height = canvas.height;
      const baseCtx = base.getContext("2d");
      if (!baseCtx) return;
      baseCtx.drawImage(canvas, 0, 0);
      baseCtx.clearRect(selectionBox.x, selectionBox.y, selectionBox.width, selectionBox.height);
      moveBaseCanvasRef.current = base;
      return;
    }

    setSelectionBox(null);
    pointerPositionRef.current = point;
    setDraftSelectionBox({ x: point.x, y: point.y, width: 0, height: 0 });
  };

  const handleEditorPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = editorCanvasRef.current;
    const point = getCanvasPoint(event);
    if (!canvas || !point) return;
    positionEditorCursor(point);
    if (!isPointerDownOnEditor) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (editorTool === "draw" || editorTool === "eraser") {
      const previousPoint = pointerPositionRef.current;
      if (!previousPoint) {
        pointerPositionRef.current = point;
        return;
      }
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.lineWidth = editorStrokeWidth;
      if (editorTool === "eraser") {
        ctx.globalCompositeOperation = "source-over";
        ctx.strokeStyle = "#ffffff";
      } else {
        ctx.globalCompositeOperation = "source-over";
        ctx.strokeStyle = activeColor;
      }
      ctx.beginPath();
      ctx.moveTo(previousPoint.x, previousPoint.y);
      ctx.lineTo(point.x, point.y);
      ctx.stroke();
      ctx.restore();
      pointerPositionRef.current = point;
      refreshAvailableColors();
      return;
    }

    if (isMovingSelectionRef.current && movingSelectionRef.current && moveBaseCanvasRef.current && selectionOffsetRef.current) {
      const nextX = Math.max(0, Math.min(canvas.width - movingSelectionRef.current.width, point.x - selectionOffsetRef.current.x));
      const nextY = Math.max(0, Math.min(canvas.height - movingSelectionRef.current.height, point.y - selectionOffsetRef.current.y));
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(moveBaseCanvasRef.current, 0, 0);
      ctx.putImageData(movingSelectionRef.current, nextX, nextY);
      setDraftSelectionBox({ x: nextX, y: nextY, width: movingSelectionRef.current.width, height: movingSelectionRef.current.height });
      return;
    }

    const start = pointerPositionRef.current;
    if (!start) return;
    setDraftSelectionBox(normalizeSelection(start, point));
  };

  const handleEditorPointerEnter = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const point = getCanvasPoint(event);
    setIsEditorHovered(true);
    if (point) {
      positionEditorCursor(point);
    }
  };

  const handleEditorPointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!isPointerDownOnEditor) return;
    const canvas = editorCanvasRef.current;
    if (!canvas) return;
    if (canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
    setIsPointerDownOnEditor(false);

    if (editorTool === "select") {
      if (isMovingSelectionRef.current) {
        const movedBox = draftSelectionBox;
        setSelectionBox(movedBox && movedBox.width > 1 && movedBox.height > 1 ? movedBox : selectionSourceRef.current);
        refreshAvailableColors();
      } else {
        setSelectionBox(draftSelectionBox && draftSelectionBox.width > 4 && draftSelectionBox.height > 4 ? draftSelectionBox : null);
      }
    }

    setDraftSelectionBox(null);
    pointerPositionRef.current = null;
    isMovingSelectionRef.current = false;
    movingSelectionRef.current = null;
    moveBaseCanvasRef.current = null;
    selectionSourceRef.current = null;
    selectionOffsetRef.current = null;
  };

  const handleEditorPointerLeave = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    setIsEditorHovered(false);
    handleEditorPointerUp(event);
  };

  const handleUndoManualEdit = useCallback(() => {
    const canvas = editorCanvasRef.current;
    if (!canvas || !editorUndoStackRef.current.length) {
      return false;
    }

    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const snapshot = editorUndoStackRef.current.pop();
    if (!ctx || !snapshot) {
      return false;
    }

    const currentSnapshot = ctx.getImageData(0, 0, canvas.width, canvas.height);
    editorRedoStackRef.current.push(currentSnapshot);
    if (editorRedoStackRef.current.length > 20) {
      editorRedoStackRef.current.shift();
    }
    ctx.putImageData(snapshot, 0, 0);
    setSelectionBox(null);
    setDraftSelectionBox(null);
    refreshAvailableColors();
    setImageStatus("Undid last manual edit.");
    return true;
  }, [refreshAvailableColors]);

  const handleRedoManualEdit = useCallback(() => {
    const canvas = editorCanvasRef.current;
    if (!canvas || !editorRedoStackRef.current.length) {
      return false;
    }

    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const snapshot = editorRedoStackRef.current.pop();
    if (!ctx || !snapshot) {
      return false;
    }

    const currentSnapshot = ctx.getImageData(0, 0, canvas.width, canvas.height);
    editorUndoStackRef.current.push(currentSnapshot);
    if (editorUndoStackRef.current.length > 20) {
      editorUndoStackRef.current.shift();
    }
    ctx.putImageData(snapshot, 0, 0);
    setSelectionBox(null);
    setDraftSelectionBox(null);
    refreshAvailableColors();
    setImageStatus("Redid manual edit.");
    return true;
  }, [refreshAvailableColors]);

  const handleApplyManualEdit = useCallback(async (saveBookAfter = false) => {
    if (manualEditSavePromiseRef.current) {
      if (saveBookAfter) {
        shouldSaveBookAfterManualEditRef.current = true;
      }
      return manualEditSavePromiseRef.current;
    }

    const canvas = editorCanvasRef.current;
    if (!canvas) return;
    const pageIndex = selectedIndex;
    const item = images[pageIndex];
    if (!item) return;

    shouldSaveBookAfterManualEditRef.current = saveBookAfter;
    setIsApplyingManualEdit(true);
    setImageStatus(null);

    const savePromise = (async () => {
      try {
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          throw new Error("Canvas context unavailable.");
        }
        drawColoringBookBorder(ctx, canvas.width, canvas.height);

        const blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob((nextBlob) => {
            if (nextBlob) {
              resolve(nextBlob);
              return;
            }
            reject(new Error("Failed to render manual edit."));
          }, "image/png");
        });

        const file = new File([blob], `manual-edit-${pageIndex + 1}.png`, {
          type: "image/png",
        });
        const prompt = `${item.prompt} [Manual edit]`;
        const formData = new FormData();
        formData.append("file", file);
        formData.append("bookId", bookId);
        formData.append("index", pageIndex.toString());
        formData.append("prompt", prompt);

        const res = await fetch("/api/coloring-books/upload", {
          method: "POST",
          body: formData,
        });
        const payload = await res.json();
        if (!res.ok) {
          throw new Error(payload.error || "Failed to save manual edit.");
        }

        let imageUrl = payload.imageUrl;
        if (mockModeEnabled) {
          imageUrl = await blobToDataUrl(blob);
        }

        const nextVersion = {
          id: globalThis.crypto?.randomUUID?.() || `ver-${Date.now()}`,
          url: imageUrl,
          storagePath: payload.storagePath,
          createdAt: payload.createdAt || new Date().toISOString(),
          prompt: payload.prompt || prompt,
          model: "manual-canvas",
        };

        const nextImages = appendVersionToImages(imagesRef.current, pageIndex, nextVersion);
        imagesRef.current = nextImages;
        setImages(nextImages);

        if (shouldSaveBookAfterManualEditRef.current) {
          await saveBookWithStructureRef.current(nextImages);
        }

        setImageStatus(`Manual edits saved as a new version for page ${pageIndex + 1}.`);
        setSelectionBox(null);
        setDraftSelectionBox(null);
        editorUndoStackRef.current = [];
        editorRedoStackRef.current = [];
      } catch (err) {
        setImageStatus(err instanceof Error ? err.message : "Failed to save manual edit.");
      } finally {
        shouldSaveBookAfterManualEditRef.current = false;
        manualEditSavePromiseRef.current = null;
        setTimeout(() => setIsApplyingManualEdit(false), 250);
      }
    })();

    manualEditSavePromiseRef.current = savePromise;
    return savePromise;
  }, [appendVersionToImages, bookId, images, mockModeEnabled, selectedIndex]);

  const invalidateManualCanvas = useCallback((statusMessage?: string) => {
    const canvas = editorCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    drawColoringBookBorder(ctx, canvas.width, canvas.height);
    renderCanvasWithSelection(null, null);
    setSelectionBox(null);
    setDraftSelectionBox(null);
    editorUndoStackRef.current = [];
    editorRedoStackRef.current = [];
    refreshAvailableColors();
    if (statusMessage) {
      setImageStatus(statusMessage);
    }
  }, [refreshAvailableColors, renderCanvasWithSelection]);

  const handleResetManualCanvas = useCallback((imageUrl?: string | null) => {
    if (!imageUrl || !editorCanvasRef.current) {
      manualCanvasResetTokenRef.current += 1;
      invalidateManualCanvas();
      return;
    }
    const canvas = editorCanvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const resetToken = ++manualCanvasResetTokenRef.current;
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      if (manualCanvasResetTokenRef.current !== resetToken) {
        return;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawColoringBookImage(ctx, image, canvas.width, canvas.height);
      renderCanvasWithSelection(null, null);
      editorUndoStackRef.current = [];
      editorRedoStackRef.current = [];
      refreshAvailableColors();
    };
    image.onerror = () => {
      if (manualCanvasResetTokenRef.current !== resetToken) {
        return;
      }
      invalidateManualCanvas("Failed to load the selected image into the manual editor.");
    };
    image.src = imageUrl;
  }, [invalidateManualCanvas, refreshAvailableColors, renderCanvasWithSelection]);

  useEffect(() => {
    handleUndoManualEditRef.current = handleUndoManualEdit;
  }, [handleUndoManualEdit]);

  useEffect(() => {
    handleRedoManualEditRef.current = handleRedoManualEdit;
  }, [handleRedoManualEdit]);

  useEffect(() => {
    handleManualEditSaveRef.current = (saveBookAfter = false) =>
      handleApplyManualEdit(saveBookAfter);
  }, [handleApplyManualEdit]);

  useEffect(() => {
    handleResetManualCanvas(selectedActiveVersionUrl);
    setSelectionBox(null);
    setDraftSelectionBox(null);
  }, [handleResetManualCanvas, selectedActiveVersionKey, selectedActiveVersionUrl]);

  const openEditModal = () => {
    const item = images[selectedIndex];
    if (!item) {
      return;
    }
    const baseVersion =
      item.versions.find((version) => version.id === item.activeVersionId) ||
      item.versions[0];
    setEditSlotOneRef(
      baseVersion
        ? {
          kind: "page-version",
          pageIndex: selectedIndex,
          versionId: baseVersion.id,
        }
        : null
    );
    setEditSlotTwoRef(null);
    setEditPickerPageIndex(selectedIndex);
    setEditModalOpen(true);
  };

  const handleSaveBook = useCallback(async (options?: { skipPendingManualEditWait?: boolean; structureOverride?: BookImage[] }) => {
    if (!organization.trim() || savingBook) {
      if (!organization.trim()) {
        setSaveStatus("Organization name is required to save.");
      }
      return;
    }

    if (!options?.skipPendingManualEditWait && manualEditSavePromiseRef.current) {
      setSaveStatus("Waiting for manual edit to finish saving...");
      await manualEditSavePromiseRef.current;
    }

    const structure = options?.structureOverride ?? imagesRef.current;
    setSavingBook(true);
    setSaveStatus(null);
    try {
      const res = await fetch("/api/coloring-books", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: bookId,
          organization,
          leadId: selectedLeadId,
          themePrompt,
          stylePrompt,
          structure,
        }),

      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || "Failed to save book.");
      setIsBookSaved(true);
      setSaveStatus("Book saved successfully.");
      setShowSavedFeedback(true);
      setTimeout(() => setShowSavedFeedback(false), 2000);
      void loadExistingBooks({ organization, leadId: selectedLeadId ?? undefined });
    } catch (err) {
      setSaveStatus(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setSavingBook(false);
    }
  }, [organization, savingBook, bookId, selectedLeadId, themePrompt, stylePrompt, loadExistingBooks]);

  useEffect(() => {
    handleSaveBookRef.current = handleSaveBook;
  }, [handleSaveBook]);

  useEffect(() => {
    saveBookWithStructureRef.current = (structureOverride?: BookImage[]) =>
      handleSaveBook(
        structureOverride
          ? { skipPendingManualEditWait: true, structureOverride }
          : { skipPendingManualEditWait: true }
      );
  }, [handleSaveBook]);

  const handleNewBook = () => {
    setBookId(globalThis.crypto?.randomUUID?.() || `book-${Date.now()}`);
    setIsBookSaved(false);
    setImages([]);
    setThemePrompt("");
    setStylePrompt("");
    setReferences([]);
    setReferenceStatus("Save the book before adding references.");
    setSaveStatus("Started a new book.");
  };


  const drawPromptOverlay = (doc: jsPDF, promptText: string, size: number) => {
    const safeText = promptText.trim() || "Missing prompt.";
    const boxWidth = size * 0.76;
    const boxHeight = size * 0.32;
    const boxX = (size - boxWidth) / 2;
    const boxY = (size - boxHeight) / 2;
    const padding = 28;
    const maxWidth = boxWidth - padding * 2;
    const maxHeight = boxHeight - padding * 2;

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(2);

    // --- PDF OVERLAY STYLE SETTINGS ---
    // Change this value (0.0 to 1.0) to adjust the transparency of the prompt box background
    const boxOpacity = 0.75;
    // ----------------------------------

    // Apply transparency to the box fill via jsPDF's runtime GState API.
    const gStateDoc = doc as jsPDF & {
      GState: new (options: { opacity: number }) => unknown;
      setGState: (state: unknown) => void;
    };
    const gState = new gStateDoc.GState({ opacity: boxOpacity });
    gStateDoc.setGState(gState);

    // Draw the box (F = fill, D = draw/border)
    doc.rect(boxX, boxY, boxWidth, boxHeight, "FD");

    // Reset opacity to 1.0 for the text and subsequent pages
    gStateDoc.setGState(new gStateDoc.GState({ opacity: 1.0 }));

    doc.setTextColor(15, 23, 42);

    let fontSize = 26;
    doc.setFontSize(fontSize);
    let lines = doc.splitTextToSize(safeText, maxWidth) as string[];
    let lineHeight = fontSize * 1.2;
    while (lines.length * lineHeight > maxHeight && fontSize > 12) {
      fontSize -= 2;
      doc.setFontSize(fontSize);
      lines = doc.splitTextToSize(safeText, maxWidth) as string[];
      lineHeight = fontSize * 1.2;
    }

    const maxLines = Math.max(1, Math.floor(maxHeight / lineHeight));
    if (lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      const lastIndex = lines.length - 1;
      lines[lastIndex] = `${lines[lastIndex].trim()}…`;
    }

    const totalHeight = lines.length * lineHeight;
    const startY = boxY + (boxHeight - totalHeight) / 2 + fontSize * 0.35;
    const centerX = size / 2;
    doc.setFontSize(fontSize);
    lines.forEach((line, lineIndex) => {
      doc.text(line, centerX, startY + lineIndex * lineHeight, {
        align: "center",
      });
    });
  };

  const handleExportPdf = async (mode: "final" | "preview") => {
    setPdfStatus(null);
    setSupabasePdfUrl(null);
    setDownloadUrl(null);
    setDownloadFilename(null);

    const pages = images.map((item) => ({
      item,
      page: item.versions.find((version) => version.id === item.activeVersionId),
    }));

    if (!images.length) {
      setPdfStatus("No images to export. Generate some first.");
      return;
    }

    const completedPages = pages.filter(p => !!p.page);

    if (mode === "final" && completedPages.length < PROMPT_COUNT) {
      setPdfStatus(`Finish all ${PROMPT_COUNT} pages before exporting the final PDF.`);
      return;
    }

    if (mode === "final" && completedPages.length === 0) {
      setPdfStatus("No images selected. Generate and select at least one image version.");
      return;
    }

    const exportPages = mode === "preview" ? pages : completedPages;

    console.log(`Starting PDF export in ${mode} mode for ${exportPages.length} pages.`);

    const isPreview = mode === "preview";
    if (isPreview) {
      setExportingPreviewPdf(true);
    } else {
      setExportingPdf(true);
    }
    try {
      const size = isPreview ? 800 : 1024;
      const doc = new jsPDF({
        orientation: "portrait",
        unit: "px",
        format: [size, size],
      });

      for (let index = 0; index < exportPages.length; index += 1) {
        const { page, item } = exportPages[index];

        if (index > 0) {
          doc.addPage([size, size], "portrait");
        }

        if (page) {
          const imageRes = await fetch(page.url);
          const imageBlob = await imageRes.blob();

          let dataUrl: string;
          if (isPreview) {
            // High compression for preview
            dataUrl = await compressImage(imageBlob, size, 0.7);
          } else {
            // Higher quality for final
            dataUrl = imageBlob.type === "image/svg+xml"
              ? await svgToPngDataUrl(await imageBlob.text(), size)
              : await compressImage(imageBlob, size, 0.9);
          }

          doc.addImage(dataUrl, "JPEG", 0, 0, size, size, undefined, "FAST");
        }

        if (isPreview) {
          console.log(`Drawing prompt overlay for page ${index + 1}`);
          drawPromptOverlay(doc, item.prompt, size);
        }
      }

      console.log("PDF generation complete, preparing to upload...");

      const pdfBlob = doc.output("blob");
      const arrayBuffer = await pdfBlob.arrayBuffer();
      const base64 = await arrayBufferToBase64(arrayBuffer);

      if (!bookId) {
        throw new Error("Missing book ID. Try saving or reloading the page.");
      }

      if (!base64) {
        throw new Error("PDF content is empty.");
      }

      const res = await fetch("/api/coloring-books/pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookId,
          pdfBase64: base64,
        }),
      });
      const payload = (await res.json()) as {
        publicUrl?: string;
        storagePath?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload?.error || "Failed to store PDF.");
      }

      const objectUrl = URL.createObjectURL(pdfBlob);
      setDownloadUrl(objectUrl);
      setSupabasePdfUrl(payload.publicUrl || null);

      // Auto-open in a new tab
      window.open(objectUrl, "_blank");
      setDownloadFilename(
        isPreview
          ? `coloring-book-${bookId}-preview.pdf`
          : `coloring-book-${bookId}.pdf`
      );
      setPdfStatus(
        isPreview
          ? "Preview PDF created and stored in Supabase."
          : "PDF created and stored in Supabase."
      );
      console.log("PDF export and upload successful.");
    } catch (err) {
      console.error("PDF Export Error:", err);
      setPdfStatus(err instanceof Error ? err.message : "PDF export failed.");
    } finally {
      if (isPreview) {
        setExportingPreviewPdf(false);
      } else {
        setExportingPdf(false);
      }
    }
  };

  const copyTextToClipboard = async (text: string) => {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const success = document.execCommand("copy");
    document.body.removeChild(textarea);
    if (!success) {
      throw new Error("Clipboard copy failed.");
    }
  };

  const loadReferences = useCallback(async () => {
    if (!bookId || !isBookSaved) {
      setReferences([]);
      return;
    }
    setLoadingReferences(true);
    try {
      const res = await fetch(`/api/coloring-books/references?bookId=${bookId}`);
      const payload = await res.json();
      if (!res.ok) throw new Error(payload?.error || "Failed to load references.");
      setReferences(payload.references || []);
    } catch (err) {
      setReferences([]);
      setReferenceStatus(err instanceof Error ? err.message : "Failed to load references.");
    } finally {
      setLoadingReferences(false);
    }
  }, [bookId, isBookSaved]);

  useEffect(() => {
    setReferences([]);
  }, [bookId, isBookSaved]);

  useEffect(() => {
    void loadReferences();
  }, [loadReferences]);

  const ensureReferencesEnabled = () => {
    if (isBookSaved) {
      return true;
    }
    setReferenceStatus("Save the book before adding references.");
    return false;
  };

  const handleAddReferencesFromUrls = async () => {
    if (!ensureReferencesEnabled()) return;
    const urls = referenceUrlInput
      .split(/\s+/)
      .map((item) => item.trim())
      .filter(Boolean);
    if (!bookId || urls.length === 0) {
      setReferenceStatus("Add one or more image URLs first.");
      return;
    }

    setAddingReferenceUrls(true);
    setReferenceStatus("Adding URL references...");
    try {
      const res = await fetch("/api/coloring-books/references", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookId, urls }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload?.error || "Failed to add URL references.");
      const counts = (payload.results || []).reduce((acc: Record<string, number>, item: { status: string }) => {
        acc[item.status] = (acc[item.status] || 0) + 1;
        return acc;
      }, {});
      setReferenceStatus(`URLs processed: ${counts.added || 0} added, ${counts.duplicate || 0} duplicates, ${counts.error || 0} errors.`);
      setReferenceUrlInput("");
      await loadReferences();
    } catch (err) {
      setReferenceStatus(err instanceof Error ? err.message : "Failed to add URL references.");
    } finally {
      setAddingReferenceUrls(false);
    }
  };

  const handleAddReferencesFromFiles = async (files: FileList | null) => {
    if (!ensureReferencesEnabled()) return;
    if (!bookId || !files?.length) return;
    setUploadingReferences(true);
    setReferenceStatus("Uploading references...");

    try {
      const formData = new FormData();
      formData.append("bookId", bookId);
      Array.from(files).forEach((file) => formData.append("files", file));
      const res = await fetch("/api/coloring-books/references", {
        method: "POST",
        body: formData,
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload?.error || "Failed to upload references.");
      const counts = (payload.results || []).reduce((acc: Record<string, number>, item: { status: string }) => {
        acc[item.status] = (acc[item.status] || 0) + 1;
        return acc;
      }, {});
      setReferenceStatus(`Files processed: ${counts.added || 0} added, ${counts.duplicate || 0} duplicates, ${counts.error || 0} errors.`);
      await loadReferences();
    } catch (err) {
      setReferenceStatus(err instanceof Error ? err.message : "Failed to upload references.");
    } finally {
      setUploadingReferences(false);
    }
  };

  const handleDeleteReference = async (referenceId: string) => {
    if (!ensureReferencesEnabled()) return;
    if (!bookId) return;
    setReferenceStatus("Deleting reference...");
    try {
      const res = await fetch("/api/coloring-books/references", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookId, referenceId }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload?.error || "Failed to delete reference.");
      setReferenceStatus("Reference deleted.");
      await loadReferences();
    } catch (err) {
      setReferenceStatus(err instanceof Error ? err.message : "Failed to delete reference.");
    }
  };

  const handleUseReferenceForPage = (reference: BookReference) => {
    if (!ensureReferencesEnabled()) return;
    const selectedPage = images[selectedIndex];
    const referenceUrl = reference.resolved_url;
    if (!selectedPage) {
      setReferenceStatus("Select a page first.");
      return;
    }
    if (!referenceUrl || !reference.storage_path) {
      setReferenceStatus("Reference image is not stored yet.");
      return;
    }

    const versionId = globalThis.crypto?.randomUUID?.() || `ver-${Date.now()}`;
    updateImageVersion(selectedIndex, {
      id: versionId,
      url: referenceUrl,
      storagePath: reference.storage_path,
      createdAt: new Date().toISOString(),
      prompt: selectedPage.prompt,
      model: reference.source_type === "upload" ? "reference-upload" : "reference-url",
    });
    setImageStatus(`Set page ${selectedIndex + 1} to selected reference image.`);
  };

  const handleUseReferenceForEdit = (reference: BookReference) => {
    if (!ensureReferencesEnabled()) return;
    if (!reference.storage_path) {
      setReferenceStatus("Reference image is not stored yet.");
      return;
    }
    openEditModal();
    setEditSlotTwoRef({ kind: "book-reference", referenceId: reference.id });
    setReferenceStatus("Reference selected as Image 2 for the current edit.");
  };

  const handleCopyPrompts = async () => {
    setCopyStatus(null);
    if (!images.length) {
      setCopyStatus("Generate prompts first so there is something to copy.");
      return;
    }
    const lines = images.map(
      (item, index) => `- ${item.prompt?.trim() || `Page ${index + 1}`}`
    );
    try {
      await copyTextToClipboard(lines.join("\n"));
      setCopyStatus("Copied prompts to clipboard.");
    } catch (err) {
      setCopyStatus(err instanceof Error ? err.message : "Copy failed.");
    }
  };

  return (
    <>
      <div className="min-h-screen bg-slate-50 text-slate-900">
        <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-6 py-12">
          <header className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold">Coloring books</h1>
              <p className="text-xs text-slate-500">
                Generate 24-page square coloring books with nano banana.
              </p>
            </div>
            <nav className="flex items-center gap-3 text-sm text-slate-600">
              <Link className="hover:text-slate-900" href="/">
                Home
              </Link>
              <Link className="hover:text-slate-900" href="/leads">
                Leads
              </Link>
              <Link className="hover:text-slate-900" href="/research">
                Research
              </Link>
              <Link className="hover:text-slate-900" href="/organizations">
                Organizations
              </Link>
              <Link className="font-medium text-slate-900" href="/coloring-books">
                Coloring books
              </Link>
            </nav>
          </header>
          {mockModeEnabled ? (
            <div className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
              Mock mode enabled — using simulated image generation.
            </div>
          ) : null}

          <section className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
              <div className="space-y-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-700">
                    Organization
                  </h2>
                  <p className="text-xs text-slate-500">
                    Type a company name and pick from the leads autocomplete.
                  </p>
                </div>
                <label className="grid gap-1 text-sm text-slate-700">
                  Organization name
                  <input
                    value={organization}
                    onChange={(event) => {
                      const value = event.target.value;
                      setOrganization(value);
                      const match = companyOptions.find(
                        (item) =>
                          item.company.toLowerCase() === value.trim().toLowerCase()
                      );
                      setSelectedLeadId(match?.id ?? null);
                    }}
                    placeholder="e.g. FC Stockholm"
                    list="lead-organizations"
                    className="rounded border border-slate-300 px-3 py-2 text-sm"
                  />
                  <datalist id="lead-organizations">
                    {companyOptions.map((item) => (
                      <option key={item.company} value={item.company} />
                    ))}
                  </datalist>
                </label>
                {loadingLeads ? (
                  <p className="text-xs text-slate-500">Loading leads...</p>
                ) : null}
                {leadError ? (
                  <p className="text-xs text-red-600">{leadError}</p>
                ) : null}
                {selectedLeadId ? (
                  <p className="text-xs text-slate-500">
                    Linked to lead #{selectedLeadId}.
                  </p>
                ) : null}
                {loadingBooks ? (
                  <p className="text-xs text-slate-500">Loading books...</p>
                ) : null}

                {existingBooks.length > 0 && (
                  <div className="mt-4 pt-4 border-t border-slate-100">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Existing Books</h3>
                    <div className="space-y-2">
                      {existingBooks.map((book) => (
                        <div
                          key={book.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => handleSelectBook(book)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              handleSelectBook(book);
                            }
                          }}
                          className={`w-full text-left p-2 text-xs rounded border transition cursor-pointer ${book.id === bookId ? 'border-slate-400 bg-white' : 'border-slate-200 hover:border-slate-300 bg-slate-50'}`}
                        >
                          <div className="font-medium text-slate-700">
                            ID: {book.id.slice(0, 8)}...
                          </div>
                          <div className="text-slate-400">
                            Updated: {new Date(book.updated_at).toLocaleDateString()}
                          </div>
                        </div>
                      ))}
                      <button
                        onClick={handleNewBook}
                        className="w-full p-2 text-xs border border-dashed border-slate-300 rounded text-slate-500 hover:bg-slate-50"
                      >
                        + Start New Book
                      </button>
                    </div>
                  </div>
                )}

              </div>
              <div className="space-y-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-700">
                    Theme prompt
                  </h2>
                  <p className="text-xs text-slate-500">
                    Provide a starter instruction and we will auto-generate 24
                    prompts.
                  </p>
                </div>
                <textarea
                  value={themePrompt}
                  onChange={(event) => setThemePrompt(event.target.value)}
                  placeholder="Example: Friendly animals playing football in a cozy town"
                  className="min-h-[100px] rounded border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 leading-6 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"

                />
                <div>
                  <h2 className="text-sm font-semibold text-slate-700">
                    Style prompt (Global)
                  </h2>
                  <p className="text-xs text-slate-500">
                    This style description is added to the end of every image prompt.
                  </p>
                </div>
                <textarea
                  value={stylePrompt}
                  onChange={(event) => setStylePrompt(event.target.value)}
                  placeholder="Example: Thick black outlines, watercolor style..."
                  className="min-h-[80px] rounded border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 leading-6 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"

                />

                <button
                  type="button"
                  onClick={() => void handleGeneratePrompts()}
                  disabled={generatingPrompts}
                  className="inline-flex items-center justify-center rounded bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-60"
                >
                  {generatingPrompts ? "Generating prompts..." : "Generate 24 prompts"}
                </button>
                {promptStatus ? (
                  <p className="text-xs text-slate-500">{promptStatus}</p>
                ) : null}
              </div>
            </div>
          </section>

          <section className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap gap-2">
              {([
                { key: "pages", label: "Pages" },
                { key: "references", label: "Reference Board" },
                { key: "export", label: "Export" },
              ] as const).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`rounded px-3 py-1.5 text-xs font-medium ${activeTab === tab.key ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600"}`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </section>

          {activeTab === "references" ? (
            <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-700">Reference Board</h2>
                <p className="text-xs text-slate-500">Add image references by URL or upload. These belong to the whole book.</p>
                {!isBookSaved ? (
                  <p className="mt-1 text-xs text-amber-700">Save the book before adding references.</p>
                ) : null}
              </div>
              <div className="grid gap-3 md:grid-cols-[1fr_auto]">
                <textarea
                  value={referenceUrlInput}
                  onChange={(event) => setReferenceUrlInput(event.target.value)}
                  placeholder="Paste one or multiple image URLs (space/newline separated)"
                  className="min-h-[90px] rounded border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={() => void handleAddReferencesFromUrls()}
                  disabled={addingReferenceUrls || !isBookSaved}
                  className="rounded bg-slate-900 px-4 py-2 text-xs text-white disabled:opacity-50"
                >
                  {addingReferenceUrls ? "Adding URLs..." : "Add URL references"}
                </button>
              </div>
              <div className="flex items-center gap-3">
                <label className={`inline-flex items-center rounded border border-slate-300 bg-white px-3 py-2 text-xs text-slate-700 ${isBookSaved ? "cursor-pointer" : "cursor-not-allowed opacity-60"}`}>
                  {uploadingReferences ? "Uploading..." : "Upload image files"}
                  <input
                    type="file"
                    multiple
                    accept="image/*"
                    className="hidden"
                    disabled={!isBookSaved}
                    onChange={(event) => void handleAddReferencesFromFiles(event.target.files)}
                  />
                </label>
                {loadingReferences ? <span className="text-xs text-slate-500">Loading references...</span> : null}
              </div>
              {referenceStatus ? <p className="text-xs text-slate-500">{referenceStatus}</p> : null}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {references.map((reference) => (
                  <article key={reference.id} className="rounded border border-slate-200 bg-white p-2">
                    <div className="aspect-square overflow-hidden rounded border border-slate-200 bg-slate-50">
                      {reference.resolved_url ? (
                        <>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={reference.resolved_url}
                            alt={reference.filename || "Reference image"}
                            crossOrigin="anonymous"
                            onClick={handleSampleColorFromImageClick}
                            className={`h-full w-full object-cover ${editorTool === "picker" || isAltColorPickerActive ? "cursor-crosshair" : ""}`}
                          />
                        </>
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[10px] text-slate-400">
                          Missing preview
                        </div>
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      <button type="button" onClick={() => handleUseReferenceForPage(reference)} className="rounded bg-slate-100 px-2 py-1 text-[10px]">Use in page</button>
                      <button type="button" onClick={() => handleUseReferenceForEdit(reference)} className="rounded bg-slate-100 px-2 py-1 text-[10px]">Use in edit</button>
                      {reference.source_type === "url" && reference.source_url ? (
                        <a href={reference.source_url} target="_blank" rel="noreferrer" className="rounded bg-slate-100 px-2 py-1 text-[10px]">Open source</a>
                      ) : null}
                      <button type="button" onClick={() => void handleDeleteReference(reference.id)} className="rounded bg-red-100 px-2 py-1 text-[10px] text-red-700">Delete</button>
                    </div>
                  </article>
                ))}
                {!references.length && !loadingReferences ? <p className="text-xs text-slate-500">No references yet.</p> : null}
              </div>
            </section>
          ) : null}

          {(activeTab === "pages" || activeTab === "export") ? (
          <section className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-700">
                  Image generation
                </h2>
                <p className="text-xs text-slate-500">
                  Generate square images with Gemini or OpenAI. Drag cards to reorder.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  Provider
                  <select
                    value={imageProvider}
                    onChange={(event) =>
                      setImageProvider(event.target.value as ImageProvider)
                    }
                    className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700"
                  >
                    <option value="gemini">Gemini</option>
                    <option value="openai">OpenAI</option>
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() => void handleGenerateAllImages()}
                  disabled={generatingImages || images.length !== PROMPT_COUNT}
                  className="inline-flex items-center justify-center rounded border border-slate-300 bg-white px-3 py-2 text-xs text-slate-700 disabled:opacity-50"
                >
                  {generatingImages ? "Generating images..." : "Generate 24 images"}
                </button>
              </div>
            </div>
            {imageStatus ? (
              <p className="mt-2 text-xs text-slate-500">{imageStatus}</p>
            ) : null}
            <div className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex-1">
                  <h2 className="text-sm font-semibold text-slate-700">
                    Save & Export
                  </h2>
                  <p className="text-xs text-slate-500">
                    Save your progress or export the final 24-page PDF.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void handleSaveBook()}
                    disabled={savingBook || isApplyingManualEdit}
                    className="inline-flex items-center justify-center rounded border border-slate-300 bg-white px-4 py-2 text-xs text-slate-700 disabled:opacity-60"
                  >
                    {savingBook ? "Saving..." : isApplyingManualEdit ? "Waiting..." : "Save Book"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportPdf("final")}
                    disabled={exportingPdf || exportingPreviewPdf}
                    className="inline-flex items-center justify-center rounded bg-slate-900 px-4 py-2 text-xs text-white disabled:opacity-60"
                  >
                    {exportingPdf ? "Creating PDF..." : "Export PDF"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportPdf("preview")}
                    disabled={exportingPdf || exportingPreviewPdf}
                    className="inline-flex items-center justify-center rounded border border-slate-300 bg-white px-4 py-2 text-xs text-slate-700 disabled:opacity-60"
                  >
                    {exportingPreviewPdf
                      ? "Creating preview PDF..."
                      : "Export Preview PDF"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyPrompts()}
                    className="inline-flex items-center justify-center rounded border border-slate-300 bg-white px-4 py-2 text-xs text-slate-700"
                  >
                    Copy prompts
                  </button>
                </div>
              </div>
              {saveStatus ? (
                <p className="mt-2 text-xs text-slate-500 font-medium">{saveStatus}</p>
              ) : null}
              {copyStatus ? (
                <p className="mt-1 text-xs text-slate-500">{copyStatus}</p>
              ) : null}
              {pdfStatus ? (
                <p className="mt-1 text-xs text-slate-500">{pdfStatus}</p>
              ) : null}
              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
                {downloadUrl ? (
                  <div className="flex flex-col gap-2 w-full mt-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={downloadUrl}
                        download={downloadFilename || `coloring-book-${bookId}.pdf`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700 transition-colors shadow-sm"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a2 2 0 002 2h12a2 2 0 002-2v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                        </svg>
                        Download PDF
                      </a>
                      <button
                        onClick={() => window.open(downloadUrl, "_blank")}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                        </svg>
                        Open in New Tab
                      </button>
                    </div>
                    {supabasePdfUrl && (
                      <p className="text-[10px] text-slate-400">
                        Cloud backup: <a href={supabasePdfUrl} target="_blank" rel="noreferrer" className="underline hover:text-slate-600 truncate max-w-xs inline-block align-bottom">{supabasePdfUrl}</a>
                      </p>
                    )}
                  </div>
                ) : null}
              </div>
            </div>
            <div className="mt-4 grid w-full min-w-0 gap-4 lg:grid-cols-[240px_1fr]">
              <div className="flex w-full min-w-0 flex-col gap-3 overflow-hidden rounded-lg border border-slate-200 bg-slate-50 p-3 lg:max-h-[640px] lg:overflow-y-auto">
                <div className="flex items-center justify-between text-xs text-slate-500 lg:block lg:mb-1">
                  <div className="whitespace-nowrap font-medium">Preview</div>
                  <div className="text-[10px] opacity-60">{images.length} pages</div>
                </div>
                {images.length ? (
                  <div className="flex min-w-0 max-w-full gap-2 overflow-x-auto pb-2 lg:flex-col lg:overflow-x-visible lg:pb-0 lg:space-y-2">
                    {images.map((item, index) => {
                      const activeVersion = item.versions.find(
                        (version) => version.id === item.activeVersionId
                      );
                      const isSelected = item.id === selectedImageId;
                      return (
                        <div
                          key={item.id}
                          id={`page-card-${item.id}`}
                          role="button"
                          tabIndex={0}
                          draggable
                          onDragStart={() => handleDragStart(index)}
                          onDragOver={(event) => event.preventDefault()}
                          onDrop={() => handleDrop(index)}
                          onClick={() => setSelectedImageId(item.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setSelectedImageId(item.id);
                            }
                          }}
                          className={`flex w-20 shrink-0 flex-col items-center gap-1 rounded border p-2 text-[10px] transition cursor-pointer sm:w-32 sm:flex-row sm:items-center sm:gap-3 sm:px-2 sm:py-2 sm:text-left sm:text-xs lg:w-full ${isSelected
                            ? "border-slate-400 bg-white"
                            : "border-transparent bg-white/70 hover:border-slate-200"
                            }`}
                        >
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded border border-slate-200 bg-white relative sm:h-12 sm:w-12">
                            {activeVersion ? (
                              <div className="relative h-full w-full">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={activeVersion.url}
                                  alt={`Preview ${index + 1}`}
                                  crossOrigin="anonymous"
                                  onClick={handleSampleColorFromImageClick}
                                  className={`box-border h-full w-full border border-black object-cover ${editorTool === "picker" || isAltColorPickerActive ? "cursor-crosshair" : ""}`}
                                />
                                {(currentlyGeneratingIndex === index || regeneratingIndex === index) && (
                                  <div className="absolute inset-0 flex items-center justify-center bg-white/50 backdrop-blur-[1px] animate-in fade-in duration-200">
                                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-slate-500" />
                                  </div>
                                )}
                              </div>
                            ) : currentlyGeneratingIndex === index || regeneratingIndex === index ? (
                              <div className="flex items-center justify-center w-full h-full bg-slate-50">
                                <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-slate-500" />
                              </div>
                            ) : (
                              <span className="text-[10px] text-slate-400">
                                Empty
                              </span>
                            )}

                          </div>

                          <div className="text-[10px] font-medium text-slate-600 sm:hidden">
                            {index + 1}
                          </div>
                          <div className="hidden flex-1 min-w-0 sm:flex sm:flex-col">
                            <div className="font-medium text-slate-700 truncate">
                              Page {index + 1}
                            </div>
                            <div className="text-[10px] text-slate-400 truncate">
                              {item.activeVersionId && item.versions.length
                                ? `${item.versions.length} attempts`
                                : "No attempts yet"}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">
                    Generate prompts to preview pages.
                  </p>
                )}
              </div>

              <div className="w-full min-w-0">
                {images[selectedIndex] ? (
                  (() => {
                    const item = images[selectedIndex];
                    const activeVersionIndex = item.versions.findIndex(
                      (version) => version.id === item.activeVersionId
                    );
                    const activeVersion =
                      activeVersionIndex >= 0
                        ? item.versions[activeVersionIndex]
                        : undefined;
                    return (
                      <div className="w-full min-w-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50 p-4 shadow-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                          <span>Page {selectedIndex + 1}</span>
                          <span className="text-[11px]">
                            Select a preview to edit
                          </span>
                        </div>
                        <div className="mt-2 rounded border border-slate-200 bg-white p-2">
                          <p className="text-[11px] font-medium text-slate-600">References (book-level)</p>
                          <div className="mt-1 flex flex-wrap gap-2">
                            {references.slice(0, 6).map((reference) => (
                              <div key={reference.id} className="flex flex-col items-center gap-1">
                                <button type="button" onClick={() => handleUseReferenceForPage(reference)} className="h-10 w-10 overflow-hidden rounded border border-slate-200">
                                  {reference.resolved_url ? (
                                    <>
                                      {/* eslint-disable-next-line @next/next/no-img-element */}
                                      <img
                                        src={reference.resolved_url}
                                        alt="Reference"
                                        crossOrigin="anonymous"
                                        onClick={handleSampleColorFromImageClick}
                                        className={`h-full w-full object-cover ${editorTool === "picker" || isAltColorPickerActive ? "cursor-crosshair" : ""}`}
                                      />
                                    </>
                                  ) : (
                                    <span className="flex h-full w-full items-center justify-center text-[8px] text-slate-400">
                                      N/A
                                    </span>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleUseReferenceForEdit(reference)}
                                  className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] text-slate-600"
                                >
                                  Edit
                                </button>
                              </div>
                            ))}
                            {!references.length ? <span className="text-[10px] text-slate-400">No references yet. Add from Reference Board.</span> : null}
                          </div>
                        </div>
                        <div className="mt-3 aspect-square w-full overflow-hidden rounded border border-slate-200 bg-white relative">
                          {activeVersion ? (
                            <div className="relative h-full w-full">
                              <canvas
                                ref={editorCanvasRef}
                                width={1024}
                                height={1024}
                                onPointerEnter={handleEditorPointerEnter}
                                onPointerDown={handleEditorPointerDown}
                                onPointerMove={handleEditorPointerMove}
                                onPointerUp={handleEditorPointerUp}
                                onPointerLeave={handleEditorPointerLeave}
                                className={`h-full w-full object-cover touch-none ${editorTool === "select" || editorTool === "picker" || isAltColorPickerActive ? "cursor-crosshair" : "cursor-none"}`}
                                aria-label={`Manual editor for coloring page ${selectedIndex + 1}`}
                              />
                              {isEditorHovered && !isAltColorPickerActive && (editorTool === "draw" || editorTool === "eraser" || editorTool === "fill") ? (
                                <div
                                  ref={editorCursorRef}
                                  className="pointer-events-none absolute left-0 top-0 z-20 -translate-x-1/2 -translate-y-1/2"
                                >
                                  {editorTool === "fill" ? (
                                    <div className="relative h-7 w-7">
                                      <div className="absolute left-1/2 top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-slate-400/50 bg-white/20" />
                                      <div className="absolute left-1/2 top-1/2 h-px w-7 -translate-x-1/2 -translate-y-1/2 bg-slate-800/65" />
                                      <div className="absolute left-1/2 top-1/2 h-7 w-px -translate-x-1/2 -translate-y-1/2 bg-slate-800/65" />
                                      <div className="absolute left-[58%] top-[38%] -translate-x-1/2 -translate-y-1/2 p-[2px]">
                                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="text-slate-700">
                                          <path d="M7 11l6-6 4 4-6 6" />
                                          <path d="M6 12l6 6" />
                                          <path d="M5 19h12" />
                                        </svg>
                                      </div>
                                    </div>
                                  ) : (
                                    <div
                                      className={`rounded-full border ${editorTool === "eraser" ? "border-rose-500 bg-white/35" : "border-slate-700 bg-slate-900/10"}`}
                                      style={{
                                        width: `${Math.max(1, ((editorCanvasRef.current?.clientWidth || 0) / 1024) * editorStrokeWidth)}px`,
                                        height: `${Math.max(1, ((editorCanvasRef.current?.clientWidth || 0) / 1024) * editorStrokeWidth)}px`,
                                      }}
                                    />
                                  )}
                                </div>
                              ) : null}
                              {(draftSelectionBox || selectionBox) ? (() => {
                                const box = draftSelectionBox || selectionBox;
                                if (!box) return null;
                                return (
                                  <div
                                    className="pointer-events-none absolute border-2 border-dashed border-slate-800"
                                    style={{
                                      left: `${(box.x / 1024) * 100}%`,
                                      top: `${(box.y / 1024) * 100}%`,
                                      width: `${(box.width / 1024) * 100}%`,
                                      height: `${(box.height / 1024) * 100}%`,
                                    }}
                                  />
                                );
                              })() : null}
                              {(regeneratingIndex === selectedIndex || currentlyGeneratingIndex === selectedIndex) && (
                                <div className="absolute inset-0 flex flex-col items-center justify-center bg-white/60 backdrop-blur-[2px] animate-in fade-in duration-300">
                                  <span className="h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-slate-600" />
                                  <span className="mt-2 text-[10px] font-bold uppercase tracking-wider text-slate-700">
                                    {isEditing ? "Editing..." : "Regenerating..."}
                                  </span>
                                </div>
                              )}
                            </div>
                          ) : regeneratingIndex === selectedIndex || currentlyGeneratingIndex === selectedIndex ? (
                            <div className="flex flex-col items-center justify-center w-full h-full bg-slate-50 gap-2">
                              <span className="h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-slate-600" />
                              <span className="text-xs text-slate-500 font-medium">Generating image...</span>
                            </div>
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-xs text-slate-400">
                              No image yet
                            </div>
                          )}

                        </div>

                        <label className="mt-3 grid gap-1 text-xs text-slate-600">
                          Prompt
                          <textarea
                            value={item.prompt}
                            onChange={(event) =>
                              handlePromptChange(selectedIndex, event.target.value)
                            }
                            className="min-h-[80px] rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                          />
                        </label>
                        <div className="mt-3 rounded border border-slate-200 bg-white p-2 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-slate-600">Manual tools:</span>
                            {(["draw", "fill", "picker", "select", "eraser"] as EditorTool[]).map((tool) => (
                              <button
                                key={tool}
                                type="button"
                                onClick={() => setEditorTool(tool)}
                                className={`rounded border px-2 py-1 text-xs capitalize ${editorTool === tool ? "border-slate-500 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700"}`}
                              >
                                {tool}
                              </button>
                            ))}
                            <label className="flex items-center gap-2 text-slate-600">
                              Size
                              <input
                                type="range"
                                min={1}
                                max={60}
                                value={editorStrokeWidth}
                                onChange={(event) => setEditorStrokeWidth(Number(event.target.value))}
                                onPointerDown={updateBrushSizePreview}
                                onPointerMove={brushSizePreviewPoint ? updateBrushSizePreview : undefined}
                                onPointerUp={hideBrushSizePreview}
                                onPointerCancel={hideBrushSizePreview}
                                onBlur={hideBrushSizePreview}
                              />
                              <span className="text-[11px] text-slate-500">{editorStrokeWidth}px</span>
                            </label>
                            <label className="flex items-center gap-2 text-slate-600">
                              Fill tolerance
                              <input
                                type="range"
                                min={0}
                                max={120}
                                value={fillTolerance}
                                onChange={(event) => setFillTolerance(Number(event.target.value))}
                              />
                            </label>
                            <label className="flex items-center gap-2 text-slate-600">
                              Closure sensitivity
                              <input
                                type="range"
                                min={0}
                                max={8}
                                value={closureSensitivity}
                                onChange={(event) => setClosureSensitivity(Number(event.target.value))}
                              />
                            </label>
                            <label className="flex items-center gap-2 text-slate-600">
                              Edge bleed
                              <input
                                type="range"
                                min={0}
                                max={4}
                                value={edgeBleed}
                                onChange={(event) => setEdgeBleed(Number(event.target.value))}
                              />
                              <span className="text-[11px] text-slate-500">{edgeBleed}px</span>
                            </label>
                            <div className="flex items-center gap-2 rounded border border-slate-200 px-2 py-1 text-slate-600">
                              Active color
                              <button
                                type="button"
                                className="h-5 w-5 rounded border border-slate-300"
                                style={{ backgroundColor: activeColor }}
                                title={activeColor}
                              />
                              <input
                                type="color"
                                value={activeColor}
                                onInput={(event) => handleActiveColorInput(event.currentTarget.value)}
                                onChange={(event) => handleActiveColorInput(event.target.value)}
                                className="h-5 w-8 cursor-pointer rounded border border-slate-300"
                                aria-label="Pick active color"
                              />
                              <button
                                type="button"
                                onClick={() => void openScreenColorPicker()}
                                className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-700"
                              >
                                Pick from screen
                              </button>
                              <span className="font-mono text-[11px] text-slate-500">{activeColor}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleResetManualCanvas(selectedActiveVersion?.url)}
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700"
                            >
                              Reset canvas
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleApplyManualEdit()}
                              disabled={!activeVersion || isApplyingManualEdit}
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 disabled:opacity-50"
                            >
                              {isApplyingManualEdit ? "Saving..." : "Save manual edit"}
                            </button>
                          </div>
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <span className="text-slate-600">Colors in image:</span>
                            {availableColors.map((color) => (
                              <button
                                key={color}
                                type="button"
                                onClick={() => setActiveColor(color)}
                                className={`h-6 w-6 rounded border ${activeColor === color ? "border-slate-900 ring-2 ring-slate-400" : "border-slate-300"}`}
                                style={{ backgroundColor: color }}
                                title={color}
                              />
                            ))}
                          </div>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleRegenerate(selectedIndex)}
                            disabled={generatingImages || regeneratingIndex !== null}
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 disabled:opacity-50 flex items-center gap-1"
                          >
                            {regeneratingIndex === selectedIndex ? (
                              <>
                                <span className="h-2 w-2 animate-spin rounded-full border border-slate-300 border-t-slate-600" />
                                Regenerating...
                              </>
                            ) : (
                              "Regenerate"
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => openEditModal()}
                            disabled={generatingImages || regeneratingIndex !== null || !activeVersion}
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 disabled:opacity-50 flex items-center gap-1"
                          >
                            {isEditing && regeneratingIndex === selectedIndex ? (
                              <>
                                <span className="h-2 w-2 animate-spin rounded-full border border-slate-300 border-t-slate-600" />
                                Editing...
                              </>
                            ) : (
                              "Edit"
                            )}
                          </button>



                          <button
                            type="button"
                            onClick={() => void handleDescribeImage(selectedIndex)}
                            disabled={generatingImages || regeneratingIndex !== null || !activeVersion || describingImage}
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 disabled:opacity-50 flex items-center gap-1"
                            title="Describe the image to update the base prompt"
                          >
                            {describingImage ? (
                              <>
                                <span className="h-2 w-2 animate-spin rounded-full border border-slate-300 border-t-slate-600" />
                                Analyzing...
                              </>
                            ) : (
                              "Describe image"
                            )}
                          </button>

                          <label className="cursor-pointer rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-50">
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(event) => {
                                const file = event.target.files?.[0];
                                if (file) {
                                  void handleUploadImage(selectedIndex, file);
                                }
                              }}
                              disabled={uploadingImage}
                            />
                            {uploadingImage ? "Uploading..." : "Upload image"}
                          </label>
                        </div>

                        {item.activeVersionId && item.versions.length ? (
                          <div className="mt-2 text-[11px] text-slate-400">
                            {item.versions.length} attempts stored in Supabase.
                            {activeVersion ? (
                              <div>
                                Viewing attempt {activeVersionIndex + 1} created{" "}
                                {new Date(
                                  activeVersion.createdAt
                                ).toLocaleString()}
                                .
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                        {item.versions.length ? (
                          <div className="mt-3">
                            <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">
                              Attempts preview
                            </div>
                            <div className="mt-2 flex gap-2 overflow-x-auto pb-2">
                              {item.versions.map((version, versionIndex) => {
                                const isActive = version.id === item.activeVersionId;
                                return (
                                  <div
                                    key={version.id}
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => {
                                      setImages((prev) =>
                                        prev.map((entry, idx) =>
                                          idx === selectedIndex
                                            ? {
                                              ...entry,
                                              activeVersionId: isActive ? undefined : version.id,
                                            }
                                            : entry
                                        )
                                      );
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        setImages((prev) =>
                                          prev.map((entry, idx) =>
                                            idx === selectedIndex
                                              ? {
                                                ...entry,
                                                activeVersionId: isActive ? undefined : version.id,
                                              }
                                              : entry
                                          )
                                        );
                                      }
                                    }}
                                    className={`relative group flex w-20 flex-col items-center gap-1 rounded border bg-white p-1 text-[10px] text-slate-500 transition cursor-pointer ${isActive
                                      ? "border-slate-500 ring-2 ring-slate-300"
                                      : "border-slate-200 hover:border-slate-300"
                                      }`}
                                  >
                                    <div className="flex h-16 w-full items-center justify-center overflow-hidden rounded border border-slate-200 bg-slate-50">
                                      {/* eslint-disable-next-line @next/next/no-img-element */}
                                      <img
                                        src={version.url}
                                        alt={`Attempt ${versionIndex + 1}`}
                                        crossOrigin="anonymous"
                                        onClick={handleSampleColorFromImageClick}
                                        className={`box-border h-full w-full border border-black object-cover ${editorTool === "picker" || isAltColorPickerActive ? "cursor-crosshair" : ""}`}
                                      />
                                    </div>
                                    <label className="flex items-center gap-1 text-[10px] text-slate-500">
                                      <input
                                        type="checkbox"
                                        checked={isActive}
                                        readOnly
                                        className="h-3 w-3 cursor-pointer"
                                      />
                                      Use in book
                                    </label>
                                    <div className="text-[9px] text-slate-400">
                                      Attempt {versionIndex + 1}
                                    </div>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (confirm("Delete this version?")) {
                                          handleDeleteVersion(selectedIndex, version.id);
                                        }
                                      }}
                                      className="absolute -right-1 -top-1 hidden h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[10px] text-white hover:bg-red-600 group-hover:flex"
                                      title="Delete this version"
                                    >
                                      ×
                                    </button>
                                  </div>

                                );
                              })}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    );
                  })()
                ) : (
                  <div className="flex min-h-[320px] items-center justify-center rounded-lg border border-dashed border-slate-200 bg-white text-sm text-slate-400">
                    Generate prompts to start editing pages.
                  </div>
                )}
              </div>
            </div>
          </section>
          ) : null}


        </main>
      </div>

      {brushSizePreviewPoint ? (
        <div
          className="pointer-events-none fixed z-[80] -translate-x-1/2 -translate-y-1/2"
          style={{
            left: `${brushSizePreviewPoint.x}px`,
            top: `${brushSizePreviewPoint.y}px`,
          }}
        >
          <div
            className={`rounded-full ${editorTool === "eraser" ? "border border-rose-500 bg-white/35" : "border border-slate-700 bg-slate-900/10"}`}
            style={{
              width: `${editorCursorDiameter}px`,
              height: `${editorCursorDiameter}px`,
            }}
          />
        </div>
      ) : null}

      {
        editModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
            <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-2xl animate-in fade-in zoom-in duration-200">
              <h2 className="text-lg font-semibold text-slate-800">Edit Image</h2>
              <p className="text-sm text-slate-500 mt-1">
                Describe the changes you want to make. Choose any attempt as Image 1 for the starting image, and optionally set Image 2 as a reference.
              </p>
              <div className="mt-3 rounded border border-slate-200 bg-slate-50 p-2">
                <p className="text-[11px] font-medium text-slate-600">Book references</p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {references.slice(0, 8).map((reference) => (
                    <button
                      key={reference.id}
                      type="button"
                      onClick={() => assignEditReferenceSlot(2, reference.id)}
                      className="h-8 w-8 overflow-hidden rounded border border-slate-200"
                      title="Use as Image 2"
                    >
                      {reference.resolved_url ? (
                        <>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={reference.resolved_url}
                            alt="Reference"
                            crossOrigin="anonymous"
                            onClick={handleSampleColorFromImageClick}
                            className={`h-full w-full object-cover ${editorTool === "picker" || isAltColorPickerActive ? "cursor-crosshair" : ""}`}
                          />
                        </>
                      ) : (
                        <span className="flex h-full w-full items-center justify-center text-[8px] text-slate-400">
                          N/A
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
              <div className="mt-4">
                <p className="text-xs font-medium text-slate-700 mb-2 px-1">Pick attempts from any page</p>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-blue-600">Image 1</span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditSlotOneRef(editSlotTwoRef);
                            setEditSlotTwoRef(null);
                          }}
                          className="text-[10px] text-slate-400 hover:text-slate-600"
                        >
                          Clear
                        </button>
                      </div>
                      <div>{editImageRefLabel(editSlotOneRef)}</div>
                    </div>
                    <div className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-purple-600">Image 2</span>
                        <button
                          type="button"
                          onClick={() => setEditSlotTwoRef(null)}
                          className="text-[10px] text-slate-400 hover:text-slate-600"
                        >
                          Clear
                        </button>
                      </div>
                      <div>{editImageRefLabel(editSlotTwoRef)}</div>
                    </div>
                  </div>

                  {(() => {
                    const pagesWithAttempts = images
                      .map((item, pageIndex) => ({
                        pageIndex,
                        attemptCount: item.versions.length,
                      }))
                      .filter((entry) => entry.attemptCount > 0);

                    if (!pagesWithAttempts.length) {
                      return (
                        <div className="mt-3 rounded border border-dashed border-slate-300 bg-white p-3 text-xs text-slate-400">
                          No attempts available yet.
                        </div>
                      );
                    }

                    const activePickerPageIndex = pagesWithAttempts.some(
                      (entry) => entry.pageIndex === editPickerPageIndex
                    )
                      ? editPickerPageIndex
                      : pagesWithAttempts[0].pageIndex;
                    const versions = images[activePickerPageIndex]?.versions ?? [];

                    return (
                      <>
                        <div className="mt-3 flex flex-wrap gap-1">
                          {pagesWithAttempts.map((entry) => (
                            <button
                              key={entry.pageIndex}
                              type="button"
                              onClick={() => setEditPickerPageIndex(entry.pageIndex)}
                              className={`rounded border px-2 py-1 text-[10px] ${entry.pageIndex === activePickerPageIndex
                                ? "border-slate-400 bg-white text-slate-700"
                                : "border-slate-200 bg-slate-100 text-slate-500 hover:bg-white"
                                }`}
                            >
                              Page {entry.pageIndex + 1} ({entry.attemptCount})
                            </button>
                          ))}
                        </div>

                        <div className="mt-3 grid grid-cols-4 gap-2 max-h-[320px] overflow-y-auto p-1">
                          {versions.map((version, index) => {
                            const isSlotOne =
                              editSlotOneRef?.kind === "page-version" &&
                              editSlotOneRef.pageIndex === activePickerPageIndex &&
                              editSlotOneRef.versionId === version.id;
                            const isSlotTwo =
                              editSlotTwoRef?.kind === "page-version" &&
                              editSlotTwoRef.pageIndex === activePickerPageIndex &&
                              editSlotTwoRef.versionId === version.id;

                            return (
                              <div
                                key={version.id}
                                className={`group relative aspect-square overflow-hidden rounded-xl border-2 transition-all duration-200 ${isSlotOne
                                  ? "border-blue-500 ring-2 ring-blue-500/20 scale-[0.98] shadow-lg shadow-blue-500/10"
                                  : isSlotTwo
                                    ? "border-purple-500 ring-2 ring-purple-500/20 scale-[0.98] shadow-lg shadow-purple-500/10"
                                    : "border-slate-200 hover:border-slate-400 hover:scale-[0.98] grayscale-[0.3] hover:grayscale-0"
                                  }`}
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={version.url}
                                  alt={`Page ${activePickerPageIndex + 1} attempt ${index + 1}`}
                                  crossOrigin="anonymous"
                                  onClick={handleSampleColorFromImageClick}
                                  className={`box-border h-full w-full border border-black object-cover ${editorTool === "picker" || isAltColorPickerActive ? "cursor-crosshair" : ""}`}
                                />
                                <div className="absolute inset-x-0 bottom-0 bg-black/55 p-1 text-[9px] font-medium text-white backdrop-blur-sm">
                                  <div>P{activePickerPageIndex + 1} V{index + 1}</div>
                                  <div className="mt-1 grid grid-cols-2 gap-1">
                                    <button
                                      type="button"
                                      onClick={() => assignEditSlot(1, activePickerPageIndex, version.id)}
                                      className={`rounded px-1 py-0.5 text-[8px] font-semibold uppercase tracking-wide ${isSlotOne
                                        ? "bg-blue-500 text-white"
                                        : "bg-white/85 text-slate-700 hover:bg-white"
                                        }`}
                                    >
                                      Image 1
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => assignEditSlot(2, activePickerPageIndex, version.id)}
                                      className={`rounded px-1 py-0.5 text-[8px] font-semibold uppercase tracking-wide ${isSlotTwo
                                        ? "bg-purple-500 text-white"
                                        : "bg-white/85 text-slate-700 hover:bg-white"
                                        }`}
                                    >
                                      Image 2
                                    </button>
                                  </div>
                                </div>
                                {isSlotOne ? (
                                  <div className="absolute left-1 top-1 rounded-full bg-blue-500 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider text-white shadow-md">
                                    Image 1
                                  </div>
                                ) : null}
                                {isSlotTwo ? (
                                  <div className="absolute left-1 top-1 rounded-full bg-purple-500 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider text-white shadow-md">
                                    Image 2
                                  </div>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>
              <textarea
                autoFocus
                value={editPrompt}
                onChange={(e) => setEditPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                    void handleEditSubmit();
                  }
                }}
                placeholder="e.g., Add a smiling sun in the corner, make the lines thicker..."
                className="mt-4 min-h-[120px] w-full rounded-lg border border-slate-300 bg-slate-50 p-3 text-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"

              />
              <div className="mt-2 grid gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const standardText = "Make it black and white line art, square aspect ratio.";
                    if (!editPrompt.includes(standardText)) {
                      setEditPrompt(prev => prev.trim() ? `${prev.trim()} ${standardText}` : standardText);
                    }
                  }}
                  className="text-[10px] text-slate-400 font-medium italic hover:text-slate-600 transition-colors text-left"
                >
                  Make it black and white line art, square aspect ratio.
                </button>
                {stylePrompt && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!editPrompt.includes(stylePrompt)) {
                        setEditPrompt(prev => prev.trim() ? `${prev.trim()} ${stylePrompt}` : stylePrompt);
                      }
                    }}
                    className="text-[10px] text-slate-400 font-medium italic hover:text-slate-600 transition-colors text-left"
                  >
                    {stylePrompt}
                  </button>
                )}
              </div>
              <div className="mt-6 flex items-center justify-end gap-3 text-xs">
                <button
                  type="button"
                  onClick={() => setEditModalOpen(false)}
                  className="px-4 py-2 text-slate-600 hover:text-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleEditSubmit()}
                  disabled={!editPrompt.trim() || isEditing || !resolveEditImageRef(editSlotOneRef)}
                  className="rounded-lg bg-slate-900 px-6 py-2 font-medium text-white hover:bg-slate-800 disabled:opacity-50 flex items-center gap-2 transition-all"
                >
                  {isEditing && (
                    <span className="h-3 w-3 animate-spin rounded-full border-2 border-slate-400 border-t-white" />
                  )}
                  <span className={isEditing ? "animate-pulse" : ""}>
                    {isEditing ? "Applying edit..." : "Apply Edit"}
                  </span>
                </button>

              </div>
            </div>
          </div>
        )}
      {showSavedFeedback && (
        <div className="fixed bottom-8 right-8 z-[100] flex animate-bounce items-center gap-2 rounded-full bg-slate-900 px-6 py-3 text-sm font-semibold text-white shadow-2xl ring-1 ring-white/20 transition-all duration-300">
          <svg
            className="h-5 w-5 text-emerald-400"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={3}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
          Saved successfully
        </div>
      )}
    </>

  );
}
