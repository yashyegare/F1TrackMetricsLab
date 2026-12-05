import { create } from 'zustand';
import circuits from './data/circuits.json';

export type ViewMode = string | null;
export type AnalysisMode = 'tracks' | 'drivers';
export type Unit = 'metric' | 'imperial' | (string & {});
export type GraphicsQuality = 'auto' | 'low' | 'high';

export interface StoreState {
  // View state
  mode: ViewMode;
  analysisMode: AnalysisMode;
  selectedId: string;
  compareId: string;
  favoriteIds: string[];
  recentIds: string[];
  collection: string;
  unit: Unit;
  graphicsQuality: GraphicsQuality;
  basemap: string;
  // Sidebar
  sidebarOpen: boolean;
  query: string;
  filterContinent: string;
  sortBy: string;
  // Command palette
  cmdOpen: boolean;
  // Actions
  setMode: (mode: ViewMode) => void;
  setAnalysisMode: (analysisMode: AnalysisMode) => void;
  setGraphicsQuality: (graphicsQuality: string) => void;
  setSelectedId: (id: string) => void;
  setCompareId: (id: string) => void;
  swapCircuits: () => void;
  setCollection: (collection: string) => void;
  toggleFavorite: (id: string) => void;
  setUnit: (unit: Unit) => void;
  setBasemap: (basemap: string) => void;
  setSidebarOpen: (open: boolean) => void;
  setQuery: (query: string) => void;
  setFilterContinent: (continent: string) => void;
  setSortBy: (sortBy: string) => void;
  setCmdOpen: (open: boolean) => void;
  toggleCmdOpen: () => void;
  // Compound actions
  selectCircuit: (id: string) => void;
}

const GRAPHICS_LEVELS: readonly string[] = ['auto', 'low', 'high'];
const isGraphicsQuality = (value: unknown): value is GraphicsQuality => typeof value === 'string' && GRAPHICS_LEVELS.includes(value);

const validId = (id: unknown): id is string => circuits.some(c => c.id === id);
const cleanIds = (value: unknown): string[] => Array.isArray(value) ? [...new Set(value.filter(validId))] : [];
const remember = (state: Pick<StoreState, 'recentIds'>, id: string) => {
  const recentIds = [id, ...state.recentIds.filter(item => item !== id)].slice(0, 6);
  saveState('f1_recent', recentIds);
  return recentIds;
};

function loadState<T>(key: string, fallback: T): T {
  try { const r = localStorage.getItem(key); return r !== null ? JSON.parse(r) as T : fallback; } catch { return fallback; }
}
function saveState(key: string, value: unknown) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* quota exceeded or private browsing — ignore */ } }

function readURLParams() {
  const p = new URLSearchParams(window.location.search);
  return {
    circuit: p.get('circuit') || null,
    mode: p.get('mode') || null,
    vs: p.get('vs') || null,
    racePace: p.get('racePace') === '1' || p.get('racePace') === 'true',
    year: p.get('year') ? Number(p.get('year')) : null,
    driverA: p.get('driverA') ? Number(p.get('driverA')) : null,
    driverB: p.get('driverB') ? Number(p.get('driverB')) : null,
  };
}

export const useStore = create<StoreState>()((set, get) => {
  const url = readURLParams();
  const requested = url.circuit || loadState<string | null>('f1_selected', null);
  const selected = validId(requested) ? requested : circuits[0].id;
  const comparison = url.vs || loadState<string | null>('f1_compare', null);
  const storedGraphics = loadState<unknown>('f1_graphics', 'auto');

  return {
    // View state
    mode: url.mode || loadState<ViewMode>('f1_mode', null),
    analysisMode: new URLSearchParams(window.location.search).get('analysis') === 'drivers' ? 'drivers' : 'tracks',
    selectedId: selected,
    compareId: validId(comparison) && comparison !== selected ? comparison : (circuits.find(c => c.id !== selected) ?? circuits[0]).id,
    favoriteIds: cleanIds(loadState<unknown>('f1_favorites', [])),
    recentIds: cleanIds(loadState<unknown>('f1_recent', [])),
    collection: 'all',
    unit: loadState<Unit>('f1_unit', 'metric'),
    graphicsQuality: isGraphicsQuality(storedGraphics) ? storedGraphics : 'auto',
    basemap: 'street',

    // Sidebar
    sidebarOpen: false,
    query: '',
    filterContinent: 'All',
    sortBy: 'name',

    // Command palette
    cmdOpen: false,

    // Actions
    setMode: (mode) => { set({ mode }); saveState('f1_mode', mode); },
    setAnalysisMode: analysisMode => set({ analysisMode }),
    setGraphicsQuality: graphicsQuality => { if (isGraphicsQuality(graphicsQuality)) { set({ graphicsQuality }); saveState('f1_graphics', graphicsQuality); } },
    setSelectedId: (id) => { if (!validId(id)) return; set(state => {
      const compareId = state.compareId === id ? state.selectedId : state.compareId;
      saveState('f1_compare', compareId); saveState('f1_selected', id);
      return { selectedId: id, compareId, recentIds: remember(state, id) };
    }); },
    setCompareId: (id) => { if (!validId(id)) return; set(state => {
      const selectedId = state.selectedId === id ? state.compareId : state.selectedId;
      saveState('f1_selected', selectedId); saveState('f1_compare', id);
      return { selectedId, compareId: id };
    }); },
    swapCircuits: () => set(state => {
      saveState('f1_selected', state.compareId); saveState('f1_compare', state.selectedId);
      return { selectedId: state.compareId, compareId: state.selectedId };
    }),
    setCollection: collection => set({ collection }),
    toggleFavorite: id => { if (!validId(id)) return; set(state => {
      const favoriteIds = state.favoriteIds.includes(id) ? state.favoriteIds.filter(item => item !== id) : [...state.favoriteIds, id];
      saveState('f1_favorites', favoriteIds); return { favoriteIds };
    }); },
    setUnit: (unit) => { set({ unit }); saveState('f1_unit', unit); },
    setBasemap: (basemap) => set({ basemap }),
    setSidebarOpen: (open) => set({ sidebarOpen: open }),
    setQuery: (query) => set({ query }),
    setFilterContinent: (c) => set({ filterContinent: c }),
    setSortBy: (s) => set({ sortBy: s }),
    setCmdOpen: (open) => set({ cmdOpen: open }),
    toggleCmdOpen: () => set((s) => ({ cmdOpen: !s.cmdOpen })),

    // Compound actions
    selectCircuit: (id) => { if (!validId(id)) return; get().setSelectedId(id); if (!get().mode) get().setMode('map'); set({ sidebarOpen: false }); },
  };
});
