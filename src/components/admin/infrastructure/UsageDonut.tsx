'use client';

import { useSyncExternalStore } from 'react';
import { Cell, Pie, PieChart, Tooltip } from 'recharts';
import { RING_BOX, ringArcs, shareText, type DonutSegment, type RingTone } from '@/lib/monitoring/donut';

/** « Le navigateur a pris la main » : faux dans le HTML du serveur et pendant l'hydratation, vrai ensuite (aucun écart à signaler à React). */
const subscribe = () => () => undefined;
const useMounted = (): boolean => useSyncExternalStore(subscribe, () => true, () => false);

interface DonutTooltipProps {
  active?: boolean;
  payload?: { payload?: DonutSegment }[];
}

function DonutTooltip({ active, payload }: DonutTooltipProps) {
  const segment = active ? payload?.[0]?.payload : undefined;
  if (!segment) return null;
  return (
    <div className="chart-tip">
      <p>{segment.label}</p>
      <p>
        <strong>{segment.shown}</strong> · {shareText(segment.share)}
      </p>
    </div>
  );
}

/** Anneau du HTML serveur : mêmes dimensions et mêmes couleurs que celui de Recharts, tracé sans trigonométrie (voir donut.ts). */
function StaticRing({ segments, tone }: { segments: readonly DonutSegment[]; tone: RingTone }) {
  const { radius, width, arcs } = ringArcs(segments, tone);
  return (
    <svg className="donut-static" viewBox={`0 0 ${RING_BOX} ${RING_BOX}`} aria-hidden="true" focusable="false">
      <g transform={`rotate(-90 ${RING_BOX / 2} ${RING_BOX / 2})`} fill="none" strokeWidth={width}>
        {arcs.map((arc) => (
          <circle key={arc.key} cx={RING_BOX / 2} cy={RING_BOX / 2} r={radius} pathLength={100} stroke={arc.color} strokeDasharray={arc.dasharray} strokeDashoffset={arc.dashoffset} />
        ))}
      </g>
    </svg>
  );
}

interface UsageDonutProps {
  segments: readonly DonutSegment[];
  /** Texte au centre : gros chiffre, puis (facultatif) un mot en dessous. */
  center: string;
  caption?: string;
  /** Phrase lue par les lecteurs d'écran : le dessin, lui, n'est jamais la seule source d'information. */
  summary: string;
  /** « meter » pour une jauge (valeur de 0 à 100), « img » pour une répartition. */
  role?: 'meter' | 'img';
  /** Valeur de la jauge (0 à 100) : lue par les lecteurs d'écran quand `role` est « meter ». */
  value?: number;
  valueText?: string;
  tooltip?: boolean;
  /** Anneau plus fin et chiffre plus petit (répartitions). */
  tone?: RingTone;
}

/**
 * Anneau Recharts (diagramme circulaire) pour la page Infrastructure. Taille fixe en unités du dessin, mise à l'échelle par le CSS : il suit la
 * largeur de la carte sans mesure en JavaScript, du téléphone au grand écran. Le HTML du serveur contient déjà l'anneau (version statique, pas de
 * case vide ni de saut de page au chargement) ; Recharts le remplace dès que la page est active, avec l'info-bulle des répartitions.
 * Départ en haut, sens des aiguilles d'une montre. Le texte du centre est du HTML (net à toutes les tailles, sélectionnable) posé par-dessus.
 */
export function UsageDonut({ segments, center, caption, summary, role = 'img', value, valueText, tooltip = false, tone = 'gauge' }: UsageDonutProps) {
  const meter = role === 'meter';
  const mounted = useMounted();
  return (
    <div
      className={`donut donut-${tone}`}
      role={role}
      aria-label={summary}
      {...(meter ? { 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.min(100, Math.max(0, value ?? 0)), 'aria-valuetext': valueText ?? summary } : {})}
    >
      {mounted ? (
        <PieChart width={RING_BOX} height={RING_BOX} margin={{ top: 0, right: 0, bottom: 0, left: 0 }} style={{ width: '100%', height: '100%' }}>
          <Pie
            data={segments as DonutSegment[]}
            dataKey="value"
            nameKey="label"
            cx="50%"
            cy="50%"
            innerRadius={tone === 'gauge' ? '76%' : '68%'}
            outerRadius="98%"
            startAngle={90}
            endAngle={-270}
            paddingAngle={tone === 'split' && segments.length > 1 ? 2 : 0}
            stroke="none"
            isAnimationActive={false}
            rootTabIndex={-1}
          >
            {segments.map((segment) => (
              <Cell key={segment.key} fill={segment.color} />
            ))}
          </Pie>
          {tooltip ? <Tooltip content={<DonutTooltip />} wrapperStyle={{ zIndex: 5, outline: 'none' }} /> : null}
        </PieChart>
      ) : (
        <StaticRing segments={segments} tone={tone} />
      )}
      <div className="donut-center" aria-hidden="true">
        <strong>{center}</strong>
        {caption ? <span>{caption}</span> : null}
      </div>
    </div>
  );
}
