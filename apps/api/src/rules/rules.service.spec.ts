import { BadRequestException } from '@nestjs/common';
import type { DocumentTemplateId } from '@pisa/shared';
import { describe, expect, it } from 'vitest';
import { buildPdfmeTemplate } from '../templates/template-registry';
import { TemplatesController } from '../templates/templates.controller';
import { RulesController } from './rules.controller';
import { RulesService } from './rules.service';

describe('RulesService & template definitions', () => {
  const rulesService = new RulesService();

  it('resuelve PiSA Texcoco y los 2 documentos exactos para IMSS', () => {
    const result = rulesService.resolveForClient('IMSS');

    expect(result.plantCode).toBe('PISA_TEXCOCO');
    expect(result.plantName).toBe('PiSA Texcoco');
    expect(result.clientType).toBe('IMSS');
    expect(result.documents.map((doc) => doc.id)).toEqual([
      'imss_acta_entrega',
      'imss_relacion_lotes',
    ]);
  });

  it('resuelve PiSA Texcoco y los 2 documentos exactos para BIENESTAR', () => {
    const result = rulesService.resolveForClient('BIENESTAR');

    expect(result.plantCode).toBe('PISA_TEXCOCO');
    expect(result.plantName).toBe('PiSA Texcoco');
    expect(result.clientType).toBe('BIENESTAR');
    expect(result.documents.map((doc) => doc.id)).toEqual([
      'bienestar_acta_entrega',
      'bienestar_relacion_lotes',
    ]);
  });

  it.each<{
    templateId: DocumentTemplateId;
    accentColor: string;
    head: string[];
  }>([
    {
      templateId: 'imss_acta_entrega',
      accentColor: '#103D8F',
      head: ['Clave', 'Descripción', 'Lote', 'Caducidad', 'Cantidad', 'Unidad'],
    },
    {
      templateId: 'imss_relacion_lotes',
      accentColor: '#103D8F',
      head: ['Clave', 'Descripción del insumo', 'Lote', 'Caducidad', 'Cant.', 'U.M.'],
    },
    {
      templateId: 'bienestar_acta_entrega',
      accentColor: '#1C7A4C',
      head: ['Clave', 'Descripción', 'Lote', 'Caducidad', 'Cantidad', 'Unidad'],
    },
    {
      templateId: 'bienestar_relacion_lotes',
      accentColor: '#1C7A4C',
      head: ['Clave', 'Descripción del insumo', 'Lote', 'Caducidad', 'Cant.', 'U.M.'],
    },
  ])(
    'carga esquemas no vacíos y coordenadas válidas para $templateId desde JSON',
    ({ templateId, accentColor, head }) => {
      const template = buildPdfmeTemplate(templateId);
      const pageSchemas = template.schemas[0] as Array<Record<string, any>>;

      expect(template.basePdf).toEqual({
        width: 215.9,
        height: 279.4,
        padding: [12, 14, 14, 14],
      });
      expect(template.schemas.length).toBe(1);
      expect(pageSchemas.length).toBeGreaterThan(0);

      for (const schema of pageSchemas) {
        expect(schema.position.y).toBeGreaterThanOrEqual(12);
        expect(schema.position.y + schema.height).toBeLessThanOrEqual(265);
      }

      const headerBar = pageSchemas.find((s) => s.name === 'headerBar');
      const itemsTable = pageSchemas.find((s) => s.name === 'itemsTable');
      expect(headerBar?.color).toBe(accentColor);
      expect(itemsTable?.head).toEqual(head);
      expect(itemsTable?.headStyles?.backgroundColor).toBe(accentColor);

      // Verifica que devuelva un clon aislado y no mute la definición estática
      headerBar!.color = '#000000';
      const freshTemplate = buildPdfmeTemplate(templateId);
      const freshHeaderBar = (freshTemplate.schemas[0] as Array<Record<string, any>>).find(
        (s) => s.name === 'headerBar',
      );
      expect(freshHeaderBar?.color).toBe(accentColor);
    },
  );

  it('valida clientType en RulesController y TemplatesController', () => {
    const rulesController = new RulesController(rulesService);
    const templatesController = new TemplatesController();

    expect(rulesController.resolve('IMSS').documents).toHaveLength(2);
    expect(() => rulesController.resolve('ISSSTE')).toThrow(BadRequestException);
    expect(() => rulesController.resolve(undefined)).toThrow(BadRequestException);

    expect(templatesController.list()).toHaveLength(4);
    expect(templatesController.list('BIENESTAR')).toHaveLength(2);
    expect(() => templatesController.list('ISSSTE')).toThrow(BadRequestException);
  });
});
