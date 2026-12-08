import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { buildPdfmeTemplate } from '../templates/template-registry';
import { TemplatesController } from '../templates/templates.controller';
import { RulesController } from './rules.controller';
import { RulesService } from './rules.service';

const IMSS_TABLE_HEAD = [
  'Clave',
  'Descripción',
  'Lote',
  'Cantidad',
  'Fecha de\nFabricacion',
  'Fecha de\nCaducidad',
];

describe('RulesService & template definitions', () => {
  const rulesService = new RulesService();

  it('resuelve PiSA Texcoco y el formato único de 3 hojas para IMSS', () => {
    const result = rulesService.resolveForClient('IMSS');

    expect(result.plantCode).toBe('PISA_TEXCOCO');
    expect(result.plantName).toBe('PiSA Texcoco');
    expect(result.clientType).toBe('IMSS');
    expect(result.documents.map((doc) => doc.id)).toEqual(['imss_cartas_entrega']);
  });

  it('resuelve PiSA Texcoco y el formato único de 3 hojas para BIENESTAR', () => {
    const result = rulesService.resolveForClient('BIENESTAR');

    expect(result.plantCode).toBe('PISA_TEXCOCO');
    expect(result.plantName).toBe('PiSA Texcoco');
    expect(result.clientType).toBe('BIENESTAR');
    expect(result.documents.map((doc) => doc.id)).toEqual(['bienestar_cartas_entrega']);
  });

  it('carga las 3 hojas (ZCV1, ZCC1, ZCV6) de imss_cartas_entrega sin logos ni duplicados', () => {
    const template = buildPdfmeTemplate('imss_cartas_entrega');

    expect(template.basePdf).toEqual({
      width: 215.9,
      height: 279.4,
      padding: [12, 14, 14, 14],
    });
    expect(template.schemas).toHaveLength(3);

    const names = new Set<string>();
    const tablePrefixes = ['zcv1_itemsTable', 'zcc1_itemsTable', 'zcv6_itemsTable'];

    template.schemas.forEach((page, pageIdx) => {
      const pageSchemas = page as Array<Record<string, any>>;
      expect(pageSchemas.length).toBeGreaterThan(0);

      for (const schema of pageSchemas) {
        expect(names.has(schema.name)).toBe(false);
        names.add(schema.name);
        expect(schema.position.y).toBeGreaterThanOrEqual(46);
        expect(schema.position.y + schema.height).toBeLessThanOrEqual(265);
      }

      expect(pageSchemas.find((s) => s.name === 'headerBar')).toBeUndefined();
      const itemsTable = pageSchemas.find((s) => s.name === tablePrefixes[pageIdx]);
      expect(itemsTable?.head).toEqual(IMSS_TABLE_HEAD);
      expect(itemsTable?.headStyles?.fontColor).toBe('#000000');
    });
  });

  it('carga las 3 hojas (ZCV7, Vicios ODL, Canje OPL) de bienestar_cartas_entrega y devuelve clones aislados', () => {
    const template = buildPdfmeTemplate('bienestar_cartas_entrega');

    expect(template.basePdf).toEqual({
      width: 215.9,
      height: 279.4,
      padding: [12, 14, 14, 14],
    });
    expect(template.schemas).toHaveLength(3);

    const names = new Set<string>();
    template.schemas.forEach((page, pageIdx) => {
      const pageSchemas = page as Array<Record<string, any>>;
      expect(pageSchemas.length).toBeGreaterThan(0);

      for (const schema of pageSchemas) {
        expect(names.has(schema.name)).toBe(false);
        names.add(schema.name);
        expect(schema.position.y).toBeGreaterThanOrEqual(pageIdx === 0 ? 54 : 12);
        expect(schema.position.y + schema.height).toBeLessThanOrEqual(265);
      }

      expect(pageSchemas.find((s) => s.name === 'headerBar')).toBeUndefined();
    });

    const page1Schemas = template.schemas[0] as Array<Record<string, any>>;
    const zcv7Title = page1Schemas.find((s) => s.name === 'zcv7_docTitle');
    expect(zcv7Title?.fontColor).toBe('#000000');

    zcv7Title!.fontColor = '#FF0000';
    const freshTemplate = buildPdfmeTemplate('bienestar_cartas_entrega');
    const freshTitle = (freshTemplate.schemas[0] as Array<Record<string, any>>).find(
      (s) => s.name === 'zcv7_docTitle',
    );
    expect(freshTitle?.fontColor).toBe('#000000');
  });

  it('valida clientType en RulesController y TemplatesController', () => {
    const rulesController = new RulesController(rulesService);
    const templatesController = new TemplatesController();

    expect(rulesController.resolve('IMSS').documents).toHaveLength(1);
    expect(rulesController.resolve('BIENESTAR').documents).toHaveLength(1);
    expect(() => rulesController.resolve('ISSSTE')).toThrow(BadRequestException);
    expect(() => rulesController.resolve(undefined)).toThrow(BadRequestException);

    expect(templatesController.list()).toHaveLength(2);
    expect(templatesController.list('IMSS')).toHaveLength(1);
    expect(templatesController.list('BIENESTAR')).toHaveLength(1);
    expect(() => templatesController.list('ISSSTE')).toThrow(BadRequestException);
  });
});
