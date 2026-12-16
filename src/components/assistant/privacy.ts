import type { ColumnAliases } from 'types/Generator';
import { columnLabel } from '../../utils/generatorConfig';

export const normalize = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9%]+/g, ' ').trim();
const personal = (field: string) => /\b(dni|cuil|cuit|correo|email|pacientes?|profesional(?:es)?|medicos?|apellidos?|telefonos?|documentos?|legajos?|nombres?|domicilio|direccion)\b/.test(normalize(field));
export const privateField = (key: string, aliases?: ColumnAliases) => personal(key) || personal(columnLabel(key, aliases));
export const sensitiveQuestion = (text: string) =>
  /\b(dni|cuil|cuit|documentos?|legajos?|domicilios?|telefonos?|correos?|emails?|apellidos?|contrasenas?|nombres? de (los |las )?(pacientes?|medicos?|profesionales?))\b/.test(normalize(text)) ||
  /@|https?:\/\/|(?:\d[ .-]?){7}/i.test(text);
