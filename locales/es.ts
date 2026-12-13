import type { Translations } from './en';

// Spanish strings. Typed against en.ts, so a missing key fails `tsc`.
const es: Translations = {
  login: {
    tagline: 'Donaciones humanitarias',
    valuePeerToPeer: 'Donaciones de persona a persona',
    value100Percent: 'El 100% llega a los beneficiarios',
    valueVerifiable: 'Cada transacción verificable en Polygon',
  },
};

export default es;
