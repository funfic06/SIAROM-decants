"use client";

// Painel "glassy" (vidro fosco) adaptado ao admin do SIAROM.
// Baseado no componente glassy-dashboard: mantém o visual (fundo, barra superior, dock, palco de vidro,
// tema claro/escuro, animações GSAP), mas SEM dados de exemplo — o conteúdo de cada tela vem de quem usa
// (pages/AdminPage.tsx e components/AdminOverview.tsx). Textos em pt-BR e valores em R$.

import { useEffect, useId, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { ArrowDownRight, ArrowRight, ArrowUpRight, Bell, ChevronRight, Moon, Search, Sun, X, type LucideIcon } from "lucide-react";
import { useGSAP } from "@gsap/react";
import { gsap } from "gsap";
import "@fontsource-variable/manrope";
import "./glassy-dashboard.css";

gsap.registerPlugin(useGSAP);

/* ───────────────────────────── Formatação (pt-BR) ───────────────────────────── */

const numberFmt = new Intl.NumberFormat("pt-BR");
const brlFmt = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const axisFmt = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });

export type CountFormat = "number" | "brl" | "percent" | "ml";

export const formatCount: Record<CountFormat, (value: number) => string> = {
  number: (value) => numberFmt.format(Math.round(value)),
  brl: (value) => brlFmt.format(value),
  percent: (value) => `${value.toFixed(1).replace(".", ",")}%`,
  ml: (value) => `${numberFmt.format(Math.round(value))} ml`,
};

export type ChartTone = "coral" | "ink" | "teal" | "ochre";

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(media.matches);
    media.addEventListener("change", update);
    update();
    return () => media.removeEventListener("change", update);
  }, []);
  return reduced;
}

/* ───────────────────────────── Primitivos ───────────────────────────── */

/** Número que "conta" até o valor. Reanima quando o valor muda (os dados do admin chegam ao vivo do Firestore). */
export function Counter({ value, format = "number" }: { value: number; format?: CountFormat }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(0);
  const reduced = usePrefersReducedMotion();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fmt = formatCount[format];
    if (reduced) { shown.current = value; el.textContent = fmt(value); return; }
    const state = { v: shown.current };
    const tween = gsap.to(state, {
      v: value, duration: 0.5, ease: "power3.out",
      onUpdate: () => { shown.current = state.v; el.textContent = fmt(state.v); },
    });
    return () => { tween.kill(); };
  }, [value, format, reduced]);
  // O texto visível é controlado pelo GSAP (conteúdo inicial constante); o leitor de tela recebe o valor final.
  return <>
    <span ref={ref} aria-hidden="true">{formatCount[format](0)}</span>
    <span className="gd-sr">{formatCount[format](value)}</span>
  </>;
}

export function Legend({ entries }: { entries: { label: string; tone: ChartTone }[] }) {
  return <div className="gd-legend">{entries.map(({ label, tone }) => (
    <span key={label}><i data-tone={tone} aria-hidden="true" />{label}</span>
  ))}</div>;
}

export function Panel({ title, subtitle, action, className = "", children }: {
  title: string; subtitle?: string; action?: ReactNode; className?: string; children: ReactNode;
}) {
  return <section className={`gd-panel ${className}`} data-gd-enter>
    <header className="gd-panel-head">
      <div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
      {action}
    </header>
    {children}
  </section>;
}

export function Metric({ title, icon, value, format, change, detail, tone }: {
  title: string; icon: ReactNode; value: number; format?: CountFormat;
  /** Variação já formatada, ex.: "+4,7%" ou "−8,0%". Omitida quando não há período anterior para comparar. */
  change?: string; detail?: string; tone?: "teal" | "coral";
}) {
  return <article className="gd-metric" data-tone={tone} data-gd-enter>
    <div className="gd-metric-head"><span>{title}</span><span className="gd-metric-icon" aria-hidden="true">{icon}</span></div>
    <strong className="gd-metric-value"><Counter value={value} format={format} /></strong>
    <div className="gd-metric-caption">
      {change && <span className="gd-delta" data-attention={tone === "coral" || change.startsWith("−")}>
        {change.startsWith("−") ? <ArrowDownRight aria-hidden="true" /> : <ArrowUpRight aria-hidden="true" />}{change}
      </span>}
      {detail && <span>{detail}</span>}
    </div>
  </article>;
}

export function StatusBadge({ label, tone = "ink" }: { label: string; tone?: ChartTone }) {
  return <span className="gd-status" data-state={tone}><i aria-hidden="true" />{label}</span>;
}

/** Seletor segmentado (ex.: 7 / 30 / 90 dias). */
export function Segmented<T extends string | number>({ options, value, onChange, label }: {
  options: { value: T; label: string }[]; value: T; onChange: (value: T) => void; label: string;
}) {
  return <div className="gd-period" role="group" aria-label={label}>
    {options.map((item) => <button type="button" key={String(item.value)} aria-pressed={item.value === value} onClick={() => onChange(item.value)}>{item.label}</button>)}
  </div>;
}

/* ───────────────────────────── Gráficos ───────────────────────────── */

export type Stack = { label: string; lower: number; upper: number };

/** Colunas empilhadas (ex.: pedidos ativos + cancelados por período). */
export function StackChart({ items, labels, tones, format, title }: {
  items: Stack[]; labels: [string, string]; tones: [ChartTone, ChartTone]; format: (value: number) => string; title: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...items.map((item) => item.lower + item.upper)) * 1.11;
  const selected = active === null ? undefined : items[active];
  return <figure className="gd-stack" aria-label={title}>
    <div className="gd-stack-meta">
      <Legend entries={labels.map((label, index) => ({ label, tone: tones[index] }))} />
      {selected && <span className="gd-chart-readout">{selected.label} · {format(selected.lower + selected.upper)}</span>}
    </div>
    <div className="gd-stack-plot" style={{ "--gd-series-count": items.length } as CSSProperties} onMouseLeave={() => setActive(null)}>
      {items.map((item, index) => (
        <button type="button" className="gd-stack-column" key={item.label}
          aria-label={`${item.label}: ${format(item.lower)} ${labels[0]}, ${format(item.upper)} ${labels[1]}`}
          aria-pressed={active === index}
          onFocus={() => setActive(index)} onBlur={() => setActive(null)}
          onMouseEnter={() => setActive(index)} onClick={() => setActive(index)}>
          <span className="gd-stack-track" aria-hidden="true">
            <span className="gd-stack-bar" style={{ height: `${(item.lower + item.upper) / max * 100}%` }}>
              <i data-tone={tones[1]} style={{ flexGrow: item.upper }} />
              <i data-tone={tones[0]} style={{ flexGrow: item.lower }} />
            </span>
          </span>
          <span className="gd-stack-label" aria-hidden="true">{item.label}</span>
        </button>
      ))}
    </div>
  </figure>;
}

type Point = [number, number];

function curve(points: Point[]) {
  return points.reduce((path, [x, y], index) => {
    if (index === 0) return `M ${x} ${y}`;
    const [previousX, previousY] = points[index - 1];
    const midpoint = (x + previousX) / 2;
    return `${path} C ${midpoint} ${previousY}, ${midpoint} ${y}, ${x} ${y}`;
  }, "");
}

export type LineSeries = { name: string; tone: ChartTone; values: number[] };

/** Gráfico de linhas com área sob a primeira série e tooltip ao passar o mouse. */
export function LineChart({ labels, series, format, title }: {
  labels: string[]; series: LineSeries[]; format: (value: number) => string; title: string;
}) {
  const fillId = `gd-line-fill-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [active, setActive] = useState<number | null>(null);
  const plotHeight = 204;
  const width = 600;
  const raw = Math.max(1, ...series.flatMap((item) => item.values)) * 1.14;
  // Escala "bonita": o topo é 4 × um passo redondo, então as quatro divisões do eixo ficam sem casas decimais estranhas.
  const quarter = raw / 4;
  const base = 10 ** Math.floor(Math.log10(quarter));
  const niceStep = [1, 2, 2.5, 5, 10].map((m) => m * base).find((v) => v >= quarter) ?? quarter;
  const max = niceStep * 4;
  const toPoints = (values: number[]): Point[] => values.map((value, index) => [index * width / Math.max(1, values.length - 1), plotHeight - value / max * plotHeight]);
  const all = series.map((item) => toPoints(item.values));
  const ticks = [max, max * 0.75, max * 0.5, max * 0.25, 0];
  const first = all[0] ?? [];
  const last = first.length ? first[first.length - 1][0] : width;
  return <figure className="gd-revenue-chart" aria-label={title}>
    <div className="gd-revenue-main">
      <div className="gd-chart-y" aria-hidden="true">{ticks.map((value) => <span key={value}>{value === 0 ? "0" : axisFmt.format(value)}</span>)}</div>
      <div className="gd-line-plot" onMouseLeave={() => setActive(null)}>
        <svg viewBox={`0 0 ${width} ${plotHeight}`} preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id={fillId} x1="0" x2="0" y1="0" y2="1" gradientUnits="objectBoundingBox">
              <stop offset="0" stopColor="var(--gd-coral)" stopOpacity=".30" />
              <stop offset="1" stopColor="var(--gd-coral)" stopOpacity=".025" />
            </linearGradient>
          </defs>
          {ticks.map((tick, index) => <line className="gd-grid-line" key={tick} x1="0" x2={width} y1={plotHeight * index / 4} y2={plotHeight * index / 4} />)}
          <g className="gd-line-reveal">
            {first.length > 0 && <path d={`${curve(first)} L ${last} ${plotHeight} H 0 Z`} fill={`url(#${fillId})`} />}
            {series.map((item, index) => <path className="gd-chart-path" key={item.name} data-tone={item.tone} d={curve(all[index])} />)}
          </g>
          {active !== null && <g>
            <line className="gd-line-cursor" x1={first[active]?.[0] ?? 0} x2={first[active]?.[0] ?? 0} y1="0" y2={plotHeight} />
            {series.map((item, index) => all[index][active] && <circle key={item.name} data-tone={item.tone} cx={all[index][active][0]} cy={all[index][active][1]} r="4" fill="var(--gd-series)" />)}
          </g>}
        </svg>
        <div className="gd-chart-zones">
          {labels.map((label, index) => <button type="button" key={label}
            aria-label={`${label}: ${series.map((item) => `${item.name} ${format(item.values[index] ?? 0)}`).join(", ")}`}
            aria-pressed={active === index}
            onFocus={() => setActive(index)} onBlur={() => setActive(null)}
            onMouseEnter={() => setActive(index)} onClick={() => setActive(index)} />)}
        </div>
        {active !== null && <div className="gd-line-tooltip" style={{ "--gd-tooltip-x": `${active / Math.max(1, labels.length - 1) * 100}%` } as CSSProperties}>
          <strong>{labels[active]}</strong>
          {series.map((item) => <span key={item.name}>{item.name} <b>{format(item.values[active] ?? 0)}</b></span>)}
        </div>}
      </div>
    </div>
    <div className="gd-chart-axis" aria-hidden="true">{labels.map((label) => <span key={label}>{label}</span>)}</div>
  </figure>;
}

export type DonutItem = { label: string; value: number; tone: ChartTone };

/** Rosca com legenda clicável. `total` aparece no centro; ao selecionar uma fatia mostra o valor dela. */
export function DonutChart({ items, totalLabel, title }: { items: DonutItem[]; totalLabel: string; title: string }) {
  const maskId = `gd-ring-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [active, setActive] = useState<number | null>(null);
  const total = items.reduce((sum, item) => sum + item.value, 0);
  const ratios = items.map((item) => (total ? item.value / total * 100 : 0));
  return <div className="gd-device" aria-label={title}>
    <div className="gd-device-ring">
      <svg viewBox="0 0 124 124" aria-hidden="true">
        <defs>
          <mask id={maskId}>
            <circle className="gd-donut-draw" cx="62" cy="62" r="47" fill="none" stroke="white" strokeWidth="15"
              pathLength="100" strokeDasharray="100 0" transform="rotate(-90 62 62)" />
          </mask>
        </defs>
        <circle cx="62" cy="62" r="47" fill="none" stroke="var(--gd-track)" strokeWidth="14" />
        <g mask={`url(#${maskId})`} transform="rotate(-90 62 62)">
          {items.map((item, index) => ratios[index] > 0 && <circle key={item.label} cx="62" cy="62" r="47" pathLength="100"
            fill="none" strokeWidth="14" data-tone={item.tone} className="gd-device-segment"
            data-muted={active !== null && index !== active}
            strokeDasharray={`${Math.max(0, ratios[index] - (items.length > 1 ? 1.1 : 0))} 100`}
            strokeDashoffset={-ratios.slice(0, index).reduce((sum, value) => sum + value, 0)} />)}
        </g>
      </svg>
      <div className="gd-device-total">
        <strong>{active === null ? <Counter value={total} /> : numberFmt.format(items[active].value)}</strong>
        <span>{active === null ? totalLabel : items[active].label}</span>
      </div>
    </div>
    <div className="gd-device-list">
      {items.map((item, index) => (
        <button type="button" key={item.label} aria-pressed={active === index}
          aria-label={`${item.label}, ${Math.round(ratios[index])}%`}
          onClick={() => setActive(active === index ? null : index)}>
          <span data-tone={item.tone}><i aria-hidden="true" />{item.label}</span>
          <span className="gd-mix-track" aria-hidden="true"><i className="gd-fill" data-tone={item.tone} style={{ width: `${ratios[index]}%` }} /></span>
          <strong>{Math.round(ratios[index])}%</strong>
        </button>
      ))}
    </div>
  </div>;
}

/* ───────────────────────────── Navegação / diálogo ───────────────────────────── */

export type GlassyView = {
  id: string; label: string; short: string; icon: LucideIcon; description: string;
  /** Frase mostrada na barra de busca do topo (estilo "pergunte ao painel"). */
  prompt: string;
};

export type GlassyNotice = { id: string; title: string; description: string; onSelect?: () => void };

function Dock({ views, active, side = false, select }: { views: readonly GlassyView[]; active: string; side?: boolean; select: (id: string) => void }) {
  const nav = useRef<HTMLElement>(null);
  const marker = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const container = nav.current;
    const indicator = marker.current;
    if (!container || !indicator) return;
    const adjust = () => {
      const current = container.querySelector<HTMLElement>('[aria-current="page"]');
      if (!current) return;
      indicator.style.width = `${current.offsetWidth}px`;
      indicator.style.height = `${current.offsetHeight}px`;
      indicator.style.transform = `translate(${current.offsetLeft}px, ${current.offsetTop}px)`;
      indicator.dataset.ready = "true";
    };
    const observer = new ResizeObserver(adjust);
    observer.observe(container);
    container.querySelectorAll("a").forEach((link) => observer.observe(link));
    adjust();
    return () => observer.disconnect();
  }, [active, views]);

  const onSelect = (event: MouseEvent<HTMLAnchorElement>, id: string) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    select(id);
  };

  return <nav ref={nav} className={side ? "gd-dock gd-dock-side" : "gd-dock gd-dock-bottom"} aria-label={side ? "Atalhos do painel" : "Seções do painel"}>
    <span ref={marker} className="gd-dock-indicator" aria-hidden="true" />
    {views.map(({ id, label, short, icon: Icon }) => (
      <a href={`#${id}`} key={id} aria-label={label} aria-current={active === id ? "page" : undefined} onClick={(event) => onSelect(event, id)}>
        <Icon aria-hidden="true" />
        <span className="gd-dock-text" aria-hidden="true">{label}</span>
        <span className="gd-dock-short" aria-hidden="true">{short}</span>
        {side && <span className="gd-dock-tip" aria-hidden="true">{label}</span>}
      </a>
    ))}
  </nav>;
}

function Dialog({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const label = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    dialog?.querySelector("input")?.focus();
  }, []);
  return <dialog className="gd-dialog" ref={ref} aria-labelledby={label} onClose={close}
    onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
    <section className="gd-dialog-inner">
      <header><h2 id={label}>{title}</h2><button type="button" className="gd-icon-button" aria-label="Fechar" onClick={() => ref.current?.close()}><X aria-hidden="true" /></button></header>
      {children}
    </section>
  </dialog>;
}

function QuickActions({ workspaceName, views, select, close }: { workspaceName: string; views: readonly GlassyView[]; select: (id: string) => void; close: () => void }) {
  const [query, setQuery] = useState("");
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const results = views.filter((view) => terms.every((term) => `${view.label} ${view.description} ${view.prompt}`.toLowerCase().includes(term)));
  return <Dialog title={`Buscar em ${workspaceName}`} close={close}>
    <label className="gd-search gd-command-input"><Search aria-hidden="true" />
      <input type="search" aria-label="Buscar uma seção do painel" placeholder="Buscar uma seção" value={query} onChange={(event) => setQuery(event.target.value)} />
    </label>
    <div className="gd-quick-list">
      {results.map(({ label, id, description, icon: Icon }) => <button key={id} type="button" onClick={() => { close(); select(id); }}>
        <Icon aria-hidden="true" /><div><strong>{label}</strong><small>{description}</small></div><ChevronRight aria-hidden="true" />
      </button>)}
      {results.length === 0 && <p className="gd-empty" role="status">Nenhuma seção encontrada.</p>}
    </div>
  </Dialog>;
}

/* ───────────────────────────── Casca do painel ───────────────────────────── */

export interface GlassyShellProps {
  views: readonly GlassyView[];
  /** Seção atual (controlada por quem usa). */
  view: string;
  onViewChange: (id: string) => void;
  /** Conteúdo da seção atual. */
  children: ReactNode;
  workspaceName?: string;
  workspaceTag?: string;
  /** Conteúdo do selo redondo da marca (ex.: <img src={logo} alt="" />). */
  logo?: ReactNode;
  /** Imagem de fundo opcional. Sem ela, usa o gradiente padrão (sem dependência externa). */
  backgroundImage?: string;
  panelFrost?: number;
  initialTheme?: "light" | "dark";
  /** Ações à direita do título da seção. */
  headActions?: ReactNode;
  /** Botões extras ao lado de tema/notificações (ex.: sair). */
  topActions?: ReactNode;
  /** Itens do sino de notificações. */
  notices?: GlassyNotice[];
  footerStart?: ReactNode;
  footerEnd?: ReactNode;
  /** Muda para reanimar a entrada dos cards (ex.: período do relatório). */
  animationKey?: string | number;
  /** Modais do admin: ficam FORA do palco, pois o vidro (backdrop-filter) prende elementos fixed. */
  overlays?: ReactNode;
}

const THEME_KEY = "siarom-admin-theme";

function readTheme(fallback: "light" | "dark"): "light" | "dark" {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === "light" || stored === "dark") return stored;
  } catch { /* armazenamento indisponível */ }
  if (typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: dark)").matches) return "dark";
  return fallback;
}

export function viewFromHash(ids: readonly string[], fallback: string) {
  if (typeof location === "undefined") return fallback;
  const id = location.hash.slice(1);
  return ids.includes(id) ? id : fallback;
}

export function GlassyShell({
  views, view, onViewChange, children, workspaceName = "SIAROM", workspaceTag = "Painel admin", logo,
  backgroundImage, panelFrost = 12, initialTheme = "light", headActions, topActions, notices = [], footerStart, footerEnd,
  animationKey = "", overlays,
}: GlassyShellProps) {
  const [theme, setTheme] = useState<"light" | "dark">(() => readTheme(initialTheme));
  const [modal, setModal] = useState<"search" | "notifications" | null>(null);
  const [readNotices, setReadNotices] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const scrollArea = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();
  const ids = views.map((item) => item.id);
  const idsKey = ids.join("|");
  const latest = useRef(onViewChange);
  latest.current = onViewChange;

  const select = (id: string) => {
    if (typeof location !== "undefined" && location.hash !== `#${id}`) history.pushState(null, "", `#${id}`);
    onViewChange(id);
  };

  // Mantém o #hash sincronizado e permite voltar/avançar do navegador entre as seções.
  useEffect(() => {
    const restore = () => { const id = location.hash.slice(1); if (idsKey.split("|").includes(id)) latest.current(id); };
    addEventListener("popstate", restore);
    addEventListener("hashchange", restore);
    return () => { removeEventListener("popstate", restore); removeEventListener("hashchange", restore); };
  }, [idsKey]);
  useEffect(() => { if (location.hash !== `#${view}`) history.replaceState(null, "", `#${view}`); }, [view]);

  useEffect(() => { try { localStorage.setItem(THEME_KEY, theme); } catch { /* ignora */ } }, [theme]);

  useEffect(() => {
    scrollArea.current?.scrollTo({ top: 0 });
    if (root.current && root.current.getBoundingClientRect().top < -20) root.current.scrollIntoView({ block: "start" });
  }, [view]);

  // Entrada animada de cada seção (os números animam sozinhos em <Counter />).
  useGSAP(() => {
    const layer = content.current;
    if (!layer || reduced) return;
    const animate = gsap.timeline({ defaults: { ease: "power3.out" } });
    animate.fromTo(layer, { opacity: 0.55, filter: "blur(5px)" }, { opacity: 1, filter: "blur(0px)", clearProps: "opacity,filter", duration: 0.2 }, 0);
    animate.from("[data-gd-enter]", { y: 18, opacity: 0, stagger: 0.028, duration: 0.34, clearProps: "transform,opacity" }, 0.02);
    const bars = layer.querySelectorAll(".gd-stack-bar");
    const line = layer.querySelector(".gd-line-reveal");
    const ring = layer.querySelector(".gd-donut-draw");
    const meters = layer.querySelectorAll(".gd-fill");
    if (bars.length) animate.from(bars, { scaleY: 0, stagger: 0.022, duration: 0.32, clearProps: "transform" }, 0.1);
    if (line) animate.fromTo(line, { clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)", duration: 0.48, clearProps: "clipPath" }, 0.1);
    if (ring) animate.fromTo(ring, { attr: { "stroke-dasharray": "0 100" } }, { attr: { "stroke-dasharray": "100 0" }, duration: 0.5 }, 0.1);
    if (meters.length) animate.from(meters, { scaleX: 0, duration: 0.4, stagger: 0.03, clearProps: "transform" }, 0.12);
  }, { scope: content, dependencies: [view, animationKey, reduced], revertOnUpdate: true });

  const current = views.find((item) => item.id === view) ?? views[0];
  const close = () => setModal(null);

  return <div className={`gd-app${backgroundImage ? " gd-has-image" : ""}`} data-theme={theme} ref={root} style={{ "--gd-panel-frost": `${Math.max(0, Math.min(36, panelFrost))}px` } as CSSProperties}>
    {backgroundImage
      ? <img className="gd-background" src={backgroundImage} alt="" aria-hidden="true" fetchPriority="high" />
      : <div className="gd-background gd-backdrop" aria-hidden="true" />}
    <div className="gd-surround">
      <header className="gd-top">
        <div className="gd-brand">
          <span className="gd-logo" aria-hidden="true">{logo}</span>
          <div><strong>{workspaceName}</strong><small>{workspaceTag}</small></div>
        </div>
        <button type="button" className="gd-ask" aria-label={`Buscar em ${workspaceName}`} onClick={() => setModal("search")}>
          <span className="gd-orb" aria-hidden="true" /><span className="gd-prompt" key={current.id}>{current.prompt}</span><Search aria-hidden="true" className="gd-ask-search" />
        </button>
        <div className="gd-top-actions">
          <button type="button" className="gd-icon-button" title={theme === "light" ? "Tema escuro" : "Tema claro"}
            aria-label={theme === "light" ? "Mudar para o tema escuro" : "Mudar para o tema claro"} onClick={() => setTheme(theme === "light" ? "dark" : "light")}>
            {theme === "light" ? <Moon aria-hidden="true" /> : <Sun aria-hidden="true" />}
          </button>
          <button type="button" className="gd-icon-button gd-notices" aria-label="Notificações" onClick={() => { setReadNotices(true); setModal("notifications"); }}>
            <Bell aria-hidden="true" />{!readNotices && notices.length > 0 && <i aria-hidden="true" />}
          </button>
          {topActions}
        </div>
      </header>

      <div className="gd-stage-wrap">
        <Dock views={views} active={view} side select={select} />
        <main className="gd-stage">
          <div className="gd-stage-scroll" ref={scrollArea}>
            <header className="gd-view-head">
              <div>
                <h1>{current.label}</h1>
                <p>{current.description}</p>
              </div>
              {headActions && <div className="gd-view-actions">{headActions}</div>}
            </header>
            <div className="gd-content" ref={content} key={view} data-view={view}>{children}</div>
          </div>
        </main>
        <Dock views={views} active={view} select={select} />
      </div>
      <footer className="gd-footer">
        {footerStart ? <span>{footerStart}</span> : <span />}
        {footerEnd && <span className="gd-footer-end">{footerEnd}</span>}
      </footer>
    </div>

    {modal === "search" && <QuickActions workspaceName={workspaceName} views={views} select={select} close={close} />}
    {modal === "notifications" && <Dialog title="Notificações" close={close}>
      <div className="gd-quick-list">
        {notices.map((item) => <button type="button" key={item.id} onClick={() => { close(); item.onSelect?.(); }}>
          <Bell aria-hidden="true" /><div><strong>{item.title}</strong><small>{item.description}</small></div><ArrowRight aria-hidden="true" />
        </button>)}
        {notices.length === 0 && <p className="gd-empty">Tudo em dia.</p>}
      </div>
    </Dialog>}
    {overlays}
  </div>;
}

export default GlassyShell;
