// Visão geral do admin: métricas reais (pedidos, clientes, remessas, catálogo) no estilo glassy-dashboard.
import { useMemo, useState } from "react";
import { ArrowRight, ArrowUpRight, Droplets, Filter, Search, ShoppingBag, TriangleAlert, Users } from "lucide-react";
import { Counter, DonutChart, LineChart, Metric, Panel, StackChart, StatusBadge, formatCount, type ChartTone, type DonutItem } from "@/components/ui/glassy-dashboard";
import type { Cliente, CustomerOrder, Remessa, RemessaStatus } from "@/lib/firebase";

export type OverviewOrder = CustomerOrder & { legacy?: boolean };
export type OverviewPeriod = 7 | 30 | 90;

type Props = {
  period: OverviewPeriod;
  orders: OverviewOrder[];
  remessas: Remessa[];
  clientes: Cliente[];
  perfumes: Record<string, unknown>[];
  onNavigate: (view: "perfumes" | "pedidos" | "clientes" | "remessas") => void;
};

const DAY = 86_400_000;
const statusLabels: Record<RemessaStatus, string> = { confirmado: "Confirmado", separado: "Separado", enviado: "Enviado", entregue: "Entregue", cancelado: "Cancelado" };
const statusTones: Record<RemessaStatus, ChartTone> = { confirmado: "ink", separado: "ochre", enviado: "teal", entregue: "teal", cancelado: "coral" };
const paymentLabels: Record<string, string> = { pix: "Pix", cartao_credito: "Cartão" };

const orderTotal = (order: CustomerOrder) => (Number(order.unitPrice) || 0) * (Number(order.quantity) || 1);
const orderMl = (order: CustomerOrder) => (Number(order.volumeMl) || 0) * (Number(order.quantity) || 1);
const timeOf = (order: CustomerOrder) => { const t = Date.parse(order.createdAt); return Number.isFinite(t) ? t : null; };
const shortDate = (time: number) => new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" }).format(new Date(time));
const dateTime = (iso: string) => { const t = Date.parse(iso); return Number.isFinite(t) ? new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(t)) : "—"; };

/** "+4,7%" / "−8,0%". Sem base de comparação (período anterior zerado) não há variação. */
function change(now: number, before: number) {
  if (before <= 0) return undefined;
  const pct = (now - before) / before * 100;
  return `${pct < 0 ? "−" : "+"}${Math.abs(pct).toFixed(1).replace(".", ",")}%`;
}

function buildBuckets(period: OverviewPeriod, end: number) {
  const count = period === 7 ? 7 : 6;
  const size = period / count;
  const start = end - period * DAY;
  return Array.from({ length: count }, (_, index) => {
    const from = start + index * size * DAY;
    const to = start + (index + 1) * size * DAY;
    return { from, to, label: shortDate(to - 1) };
  });
}

const activityFilters = ["Todos", "Sem remessa", "Em remessa", "Cancelados"] as const;

export default function AdminOverview({ period, orders, remessas, clientes, perfumes, onNavigate }: Props) {
  const data = useMemo(() => {
    const now = Date.now();
    const end = new Date(new Date(now).setHours(23, 59, 59, 999)).getTime() + 1;
    const from = end - period * DAY;
    const prevFrom = from - period * DAY;
    const remessaOrderIds = new Set(remessas.flatMap((r) => r.orderIds));
    const active = (o: OverviewOrder) => o.status !== "cancelado";

    const inPeriod = orders.filter((o) => { const t = timeOf(o); return t !== null && t >= from && t < end; });
    const inPrev = orders.filter((o) => { const t = timeOf(o); return t !== null && t >= prevFrom && t < from; });
    const activePeriod = inPeriod.filter(active);
    const activePrev = inPrev.filter(active);

    const revenue = activePeriod.reduce((sum, o) => sum + orderTotal(o), 0);
    const revenuePrev = activePrev.reduce((sum, o) => sum + orderTotal(o), 0);
    const payments = new Map<string, number>();
    activePeriod.forEach((o) => { const key = paymentLabels[o.payment] ?? "A definir"; payments.set(key, (payments.get(key) || 0) + orderTotal(o)); });
    const streams = ["Pix", "Cartão", "A definir"].map((label) => ({ label, value: payments.get(label) || 0 }));

    const buckets = buildBuckets(period, end).map((bucket) => {
      const list = inPeriod.filter((o) => { const t = timeOf(o)!; return t >= bucket.from && t < bucket.to; });
      return {
        label: bucket.label,
        ativos: list.filter(active).length,
        cancelados: list.length - list.filter(active).length,
        receita: list.filter(active).reduce((sum, o) => sum + orderTotal(o), 0),
        valorCancelado: list.filter((o) => !active(o)).reduce((sum, o) => sum + orderTotal(o), 0),
      };
    });

    const allActive = orders.filter(active);
    const semRemessa = allActive.filter((o) => !o.legacy && o.id && !remessaOrderIds.has(o.id));
    const newClients = clientes.filter((c) => { const t = Date.parse(c.criadoEm); return Number.isFinite(t) && t >= from && t < end; }).length;

    const perfumeCount = new Map<string, number>();
    allActive.forEach((o) => perfumeCount.set(o.perfumeName || "Sem nome", (perfumeCount.get(o.perfumeName || "Sem nome") || 0) + 1));
    const ranked = Array.from(perfumeCount.entries()).sort((a, b) => b[1] - a[1]);
    const tones: ChartTone[] = ["coral", "ink", "teal"];
    const top: DonutItem[] = ranked.slice(0, 3).map(([label, value], index) => ({ label, value, tone: tones[index] }));
    const others = ranked.slice(3).reduce((sum, [, value]) => sum + value, 0);
    if (others > 0) top.push({ label: "Outros", value: others, tone: "ochre" });

    const byStatus = (Object.keys(statusLabels) as RemessaStatus[]).map((status) => ({ status, count: remessas.filter((r) => (r.status || "confirmado") === status).length }));
    const published = perfumes.filter((p) => p.available !== false).length;

    const recent = [...orders].sort((a, b) => (timeOf(b) ?? 0) - (timeOf(a) ?? 0)).map((o) => {
      const emRemessa = Boolean(o.id && remessaOrderIds.has(o.id));
      const state = o.status === "cancelado" ? "Cancelados" : o.legacy ? "Legado" : emRemessa ? "Em remessa" : "Sem remessa";
      return { order: o, state };
    });

    return {
      revenue, revenuePrev, streams, buckets, activePeriod, activePrev, semRemessa: semRemessa.length, newClients, top,
      ml: allActive.reduce((sum, o) => sum + orderMl(o), 0), byStatus, published, recent, totalActive: allActive.length,
    };
  }, [period, orders, remessas, clientes, perfumes]);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<(typeof activityFilters)[number]>("Todos");
  const needle = query.trim().toLowerCase();
  const rows = data.recent.filter(({ order, state }) =>
    (filter === "Todos" || state === filter) && (!needle || `${order.customerName} ${order.perfumeName} ${order.brand}`.toLowerCase().includes(needle))).slice(0, 8);

  const periodLabel = `últimos ${period} dias`;
  const stateTone = (state: string): ChartTone => state === "Cancelados" ? "coral" : state === "Em remessa" ? "teal" : state === "Sem remessa" ? "ochre" : "ink";
  const stateText = (state: string) => state === "Cancelados" ? "Cancelado" : state;

  return <div className="gd-analytics">
    <div className="gd-command-grid">
      <Panel title="Receita estimada" subtitle={periodLabel} className="gd-balance" action={<span className="gd-unit">BRL</span>}>
        <div className="gd-balance-number"><Counter value={data.revenue} format="brl" /></div>
        <div className="gd-balance-change">
          {change(data.revenue, data.revenuePrev) && <span className="gd-delta" data-attention={change(data.revenue, data.revenuePrev)!.startsWith("−")}><ArrowUpRight aria-hidden="true" />{change(data.revenue, data.revenuePrev)}</span>}
          <span>{data.revenuePrev > 0 ? "vs período anterior" : "pedidos ativos com valor cadastrado"}</span>
        </div>
        <div className="gd-balance-actions">
          <button type="button" className="gd-primary" onClick={() => onNavigate("pedidos")}>Ver pedidos <ArrowUpRight aria-hidden="true" /></button>
          <button type="button" className="gd-secondary" onClick={() => onNavigate("remessas")}>Ver remessas <ArrowRight aria-hidden="true" /></button>
        </div>
        <div className="gd-streams" aria-label="Receita por forma de pagamento">{data.streams.map((item) => (
          <div key={item.label}><span>{item.label}</span><strong>{formatCount.brl(item.value)}</strong></div>
        ))}</div>
      </Panel>
      <div className="gd-summary">
        <Metric title="Pedidos ativos" icon={<ShoppingBag />} value={data.activePeriod.length} change={change(data.activePeriod.length, data.activePrev.length)} detail={periodLabel} tone="teal" />
        <Metric title="Clientes" icon={<Users />} value={clientes.length} detail={data.newClients > 0 ? `+${data.newClients} no período` : "cadastrados"} />
        <Metric title="Volume reservado" icon={<Droplets />} value={data.ml} format="ml" detail="em pedidos ativos" />
        <Metric title="Sem remessa" icon={<TriangleAlert />} value={data.semRemessa} detail={data.semRemessa > 0 ? "aguardando caixa" : "tudo agrupado"} tone={data.semRemessa > 0 ? "coral" : undefined} />
      </div>
      <Panel title="Pedidos por período" subtitle={`Ativos e cancelados · ${periodLabel}`} className="gd-command-chart">
        <StackChart items={data.buckets.map((b) => ({ label: b.label, lower: b.ativos, upper: b.cancelados }))}
          labels={["Ativos", "Cancelados"]} tones={["ink", "coral"]} format={formatCount.number} title="Pedidos por período" />
      </Panel>
      <div className="gd-command-side">
        <Panel title="Catálogo publicado" className="gd-capacity">
          <div className="gd-capacity-track" role="meter" aria-label="Perfumes publicados" aria-valuenow={data.published} aria-valuemin={0} aria-valuemax={Math.max(1, perfumes.length)}>
            <span className="gd-fill" style={{ width: `${perfumes.length ? data.published / perfumes.length * 100 : 0}%` }} />
          </div>
          <div className="gd-capacity-label"><span><strong>{data.published}</strong> publicados</span><span>{perfumes.length} no catálogo</span></div>
        </Panel>
        <Panel title="Remessas por status" subtitle={`${remessas.length} no total`} className="gd-approvals">
          <div className="gd-rank">
            {data.byStatus.map(({ status, count }) => (
              <button type="button" key={status} data-tone={statusTones[status]} onClick={() => onNavigate("remessas")} aria-label={`${statusLabels[status]}: ${count}`}>
                <span>{statusLabels[status]}</span>
                <span className="gd-mix-track" aria-hidden="true"><i className="gd-fill" style={{ width: `${remessas.length ? count / remessas.length * 100 : 0}%` }} /></span>
                <strong>{count}</strong>
              </button>
            ))}
          </div>
        </Panel>
      </div>
      <Panel title="Pedidos recentes" className="gd-activity" action={
        <div className="gd-table-tools">
          <label className="gd-search"><Search aria-hidden="true" /><input type="search" placeholder="Buscar pedido" aria-label="Buscar pedido" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
          <label className="gd-filter"><Filter aria-hidden="true" /><select aria-label="Filtrar pedidos" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
            {activityFilters.map((item) => <option key={item}>{item}</option>)}
          </select></label>
        </div>
      }>
        <div className="gd-table-scroll">
          <table><thead><tr><th scope="col">Cliente</th><th scope="col">Fragrância</th><th scope="col">Volume</th><th scope="col">Situação</th><th scope="col">Data</th></tr></thead>
            <tbody>{rows.map(({ order, state }) => <tr key={order.id}>
              <td>{order.customerName || "—"}</td><td>{order.perfumeName}</td>
              <td>{order.isApc ? `APC + ${order.volumeMl} ml` : `${order.volumeMl} ml`}{order.quantity > 1 ? ` · x${order.quantity}` : ""}</td>
              <td><StatusBadge label={stateText(state)} tone={stateTone(state)} /></td><td>{dateTime(order.createdAt)}</td>
            </tr>)}</tbody>
          </table>
        </div>
        {rows.length === 0 && <p className="gd-empty" role="status">{orders.length === 0 ? "Nenhum pedido registrado ainda." : "Nenhum pedido encontrado."}</p>}
      </Panel>
    </div>

    <div className="gd-analytics-grid">
      <Panel title="Receita no período" subtitle="Valor dos pedidos ativos e dos cancelados (R$)"
        action={<div className="gd-legend"><span data-tone="coral"><i aria-hidden="true" />Receita</span><span data-tone="ink"><i aria-hidden="true" />Cancelados</span></div>}>
        <LineChart title="Receita e valor cancelado por período" labels={data.buckets.map((b) => b.label)} format={formatCount.brl}
          series={[{ name: "Receita", tone: "coral", values: data.buckets.map((b) => b.receita) }, { name: "Cancelados", tone: "ink", values: data.buckets.map((b) => b.valorCancelado) }]} />
      </Panel>
      <Panel title="Perfumes mais pedidos" subtitle="Pedidos ativos, todos os períodos" className="gd-device-panel">
        {data.top.length === 0 ? <p className="gd-empty" role="status">Sem pedidos ativos ainda.</p>
          : <DonutChart items={data.top} totalLabel="Pedidos" title="Perfumes mais pedidos" />}
      </Panel>
    </div>
  </div>;
}

