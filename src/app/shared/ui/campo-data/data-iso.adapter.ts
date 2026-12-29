import { EnvironmentProviders, Injectable, Provider, inject, makeEnvironmentProviders } from '@angular/core';
import { DateAdapter, MAT_DATE_FORMATS, NativeDateAdapter } from '@angular/material/core';
import { MatDatepickerIntl } from '@angular/material/datepicker';

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const pad = (n: number, tam = 2): string => String(n).padStart(tam, '0');
const paraIso = (d: Date): string => `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const paraDate = (iso: string): Date => {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(a, m - 1, d);
};

/** `dd/mm/aaaa` ou `ddmmaaaa` digitado → ISO. Incompleta ou inexistente (31/02) → null. */
export function dataBrParaIso(texto: string): string | null {
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(texto.trim()) ?? /^(\d{2})(\d{2})(\d{4})$/.exec(texto.trim());
  if (!m) return null;
  const iso = `${m[3]}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
  return dataIsoValida(iso) ? iso : null;
}

function dataIsoValida(iso: string): boolean {
  return ISO.test(iso) && paraIso(paraDate(iso)) === iso;
}

/**
 * Datepicker do Material com valor `yyyy-MM-dd` (o mesmo do `<input type="date">`) e texto dd/mm/aaaa.
 * O campo nativo segue o idioma do navegador e mostra mm/dd/aaaa no Chrome em inglês.
 */
@Injectable()
export class DataIsoAdapter extends DateAdapter<string> {
  private readonly nomes = inject(NativeDateAdapter);

  constructor() {
    super();
    this.setLocale('pt-BR');
    this.nomes.setLocale('pt-BR');
  }

  getYear = (d: string): number => Number(d.slice(0, 4));
  getMonth = (d: string): number => Number(d.slice(5, 7)) - 1;
  getDate = (d: string): number => Number(d.slice(8, 10));
  getDayOfWeek = (d: string): number => paraDate(d).getDay();
  getMonthNames = (estilo: 'long' | 'short' | 'narrow'): string[] => this.nomes.getMonthNames(estilo);
  getDateNames = (): string[] => Array.from({ length: 31 }, (_, i) => String(i + 1));
  getDayOfWeekNames = (estilo: 'long' | 'short' | 'narrow'): string[] => this.nomes.getDayOfWeekNames(estilo);
  getYearName = (d: string): string => d.slice(0, 4);
  getFirstDayOfWeek = (): number => 0;
  getNumDaysInMonth = (d: string): number => new Date(this.getYear(d), this.getMonth(d) + 1, 0).getDate();
  clone = (d: string): string => d;
  createDate = (ano: number, mes: number, dia: number): string => paraIso(new Date(ano, mes, dia));
  today = (): string => paraIso(new Date());
  parse = (valor: unknown): string | null => {
    const texto = String(valor ?? '').trim();
    return texto ? (dataBrParaIso(texto) ?? this.invalid()) : null;
  };
  format = (d: string, formato: Intl.DateTimeFormatOptions): string =>
    new Intl.DateTimeFormat('pt-BR', formato).format(paraDate(d));
  addCalendarYears = (d: string, anos: number): string => this.addCalendarMonths(d, anos * 12);
  addCalendarMonths = (d: string, meses: number): string => {
    const primeiro = new Date(this.getYear(d), this.getMonth(d) + meses, 1);
    const ultimo = new Date(primeiro.getFullYear(), primeiro.getMonth() + 1, 0).getDate();
    primeiro.setDate(Math.min(this.getDate(d), ultimo));
    return paraIso(primeiro);
  };
  addCalendarDays = (d: string, dias: number): string => {
    const data = paraDate(d);
    data.setDate(data.getDate() + dias);
    return paraIso(data);
  };
  toIso8601 = (d: string): string => d;
  isDateInstance = (obj: unknown): boolean => typeof obj === 'string';
  isValid = (d: string): boolean => dataIsoValida(d);
  invalid = (): string => 'invalida';

  /** Aceita também o ISO com hora que vem da API. */
  override deserialize(valor: unknown): string | null {
    const texto = String(valor ?? '').slice(0, 10);
    return texto ? (dataIsoValida(texto) ? texto : this.invalid()) : null;
  }
}

function rotulosPtBr(): MatDatepickerIntl {
  return Object.assign(new MatDatepickerIntl(), {
    calendarLabel: 'Calendário',
    openCalendarLabel: 'Abrir calendário',
    closeCalendarLabel: 'Fechar calendário',
    prevMonthLabel: 'Mês anterior',
    nextMonthLabel: 'Próximo mês',
    prevYearLabel: 'Ano anterior',
    nextYearLabel: 'Próximo ano',
    prevMultiYearLabel: 'Anos anteriores',
    nextMultiYearLabel: 'Próximos anos',
    switchToMonthViewLabel: 'Escolher a data',
    switchToMultiYearViewLabel: 'Escolher mês e ano',
  });
}

const DATA_BR = { day: '2-digit', month: '2-digit', year: 'numeric' } as const;

export const DATAS_BR: Provider[] = [
  NativeDateAdapter,
  { provide: DateAdapter, useClass: DataIsoAdapter },
  { provide: MatDatepickerIntl, useFactory: rotulosPtBr },
  {
    provide: MAT_DATE_FORMATS,
    useValue: {
      parse: { dateInput: null },
      display: {
        dateInput: DATA_BR,
        monthLabel: { month: 'short' },
        monthYearLabel: { month: 'short', year: 'numeric' },
        dateA11yLabel: { day: 'numeric', month: 'long', year: 'numeric' },
        monthYearA11yLabel: { month: 'long', year: 'numeric' },
      },
    },
  },
];

/** Datas em dd/mm/aaaa em todo o sistema, qualquer que seja o idioma do navegador. */
export function provideDatasBr(): EnvironmentProviders {
  return makeEnvironmentProviders(DATAS_BR);
}
