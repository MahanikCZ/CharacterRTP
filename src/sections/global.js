/**
 * Sekce „Celkové“: nastavení celé postavy. Velikost zvětší nebo zmenší
 * všechny části rovnoměrně ve všech osách (X, Y, Z) od středu kvádru.
 */
export default {
  id: 'global',
  name: 'Celkové',
  props: [
    { key: 'scale', label: 'Velikost', axis: 'X, Y, Z', min: 0.1, max: 5, step: 0.01, default: 1, unit: '×' },
  ],
  transform(parts, { scale }) {
    return parts.map((m) => m.scaled(scale));
  },
};
