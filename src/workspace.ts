import { create } from "zustand";

export type Mode = "converter" | "serial" | "studio";
export type Slide = { id: string; title: string; text: string; imageName?: string; imageData?: string; fontSize?: number; fontColor?: string; fontFamily?: string; backgroundColor?: string; bold?: boolean; animation?: string };
type WorkspaceState = {
  mode: Mode; title: string; slides: Slide[]; activeSlide: number;
  navOpen: boolean; toolsOpen: boolean; dark: boolean; command: string;
  setMode: (mode: Mode) => void; setTitle: (title: string) => void;
  setCommand: (command: string) => void; setDark: (dark: boolean) => void;
  toggleNav: () => void; setToolsOpen: (open: boolean) => void;
  addSlides: (slides: Slide[]) => void; updateSlide: (id: string, patch: Partial<Slide>) => void;
  setActiveSlide: (index: number) => void; reorderSlide: (from: number, to: number) => void;
  loadSlides: (slides: Slide[]) => void; removeSlide: (index: number) => void; reset: () => void;
};
const initialSlides: Slide[] = [{ id: "slide-1", title: "Your presentation", text: "Start creating something exceptional." }];
export const useWorkspace = create<WorkspaceState>((set) => ({
  mode: "studio", title: "Untitled project", slides: initialSlides, activeSlide: 0,
  navOpen: false, toolsOpen: false, dark: false, command: "",
  setMode: (mode) => set({ mode, toolsOpen: true }),
  setTitle: (title) => set({ title }),
  setCommand: (command) => set({ command }),
  setDark: (dark) => set({ dark }),
  toggleNav: () => set((s) => ({ navOpen: !s.navOpen })),
  setToolsOpen: (toolsOpen) => set({ toolsOpen }),
  addSlides: (slides) => set((s) => {
    const base = s.mode === "serial" && s.slides.length === 1 && !s.slides[0].imageData ? [] : s.slides;
    const nextSlides = [...base, ...slides].slice(0, 40);
    return { slides: nextSlides, activeSlide: Math.max(0, Math.min(base.length, nextSlides.length - 1)) };
  }),
  updateSlide: (id, patch) => set((s) => ({ slides: s.slides.map(x => x.id === id ? { ...x, ...patch } : x) })),
  setActiveSlide: (activeSlide) => set((s) => ({ activeSlide: Math.max(0, Math.min(activeSlide, s.slides.length - 1)) })),
  reorderSlide: (from, to) => set((s) => {
    if (from < 0 || from >= s.slides.length || to < 0 || to >= s.slides.length || from === to) return {};
    const slides = [...s.slides];
    const [moved] = slides.splice(from, 1);
    slides.splice(to, 0, moved);
    const activeId = s.slides[s.activeSlide]?.id;
    return { slides, activeSlide: Math.max(0, slides.findIndex((slide) => slide.id === activeId)) };
  }),
  loadSlides: (slides) => set({ slides: slides.length ? slides.slice(0, 40) : initialSlides, activeSlide: 0 }),
  removeSlide: (index) => set((s) => {
    if (s.slides.length <= 1 || index < 0 || index >= s.slides.length) return {};
    const slides = s.slides.filter((_, i) => i !== index);
    return { slides, activeSlide: Math.max(0, Math.min(s.activeSlide > index ? s.activeSlide - 1 : s.activeSlide, slides.length - 1)) };
  }),
  reset: () => set({ mode: "studio", title: "Untitled project", slides: initialSlides, activeSlide: 0, toolsOpen: false, command: "" })
}));
