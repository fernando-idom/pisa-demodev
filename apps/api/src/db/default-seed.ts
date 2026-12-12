import type { UpsertLegalRepresentative, UpsertSapCenter } from '@pisa/shared';

export interface DefaultRepresentativeSeed extends UpsertLegalRepresentative {
  id: string;
}

export const DEFAULT_REPRESENTATIVES: DefaultRepresentativeSeed[] = [
  { id: 'rep-leg-01', representativeName: 'Lic. Ana Torres Villalobos', roleTitle: 'Apoderada Legal · PiSA Texcoco', sealCode: 'PISA-LEG-001' },
  { id: 'rep-leg-02', representativeName: 'Lic. Fernando Salgado Mejía', roleTitle: 'Apoderado Legal · PiSA Tlajomulco', sealCode: 'PISA-LEG-002' },
  { id: 'rep-leg-03', representativeName: 'Lic. Valeria Domínguez Cruz', roleTitle: 'Apoderada Legal · PiSA Sector Salud', sealCode: 'PISA-LEG-003' },
  { id: 'rep-leg-04', representativeName: 'Lic. Ricardo Peña Ortiz', roleTitle: 'Apoderado Legal · PiSA Embarques Gobierno', sealCode: 'PISA-LEG-004' },
  { id: 'rep-leg-05', representativeName: 'Lic. Sofía Mendoza Aguilar', roleTitle: 'Apoderada Legal · AMSA Texcoco', sealCode: 'AMSA-LEG-001' },
  { id: 'rep-leg-06', representativeName: 'Lic. Héctor Navarro Paredes', roleTitle: 'Apoderado Legal · Distribución AMSA', sealCode: 'AMSA-LEG-002' },
  { id: 'rep-leg-07', representativeName: 'Lic. Mónica Ruiz Cárdenas', roleTitle: 'Apoderada Legal · AMSA Licitaciones', sealCode: 'AMSA-LEG-003' },
  { id: 'rep-leg-08', representativeName: 'Lic. Eduardo Castillo Vargas', roleTitle: 'Apoderado Legal · Operaciones EWM', sealCode: 'PISA-LEG-005' },
  { id: 'rep-leg-09', representativeName: 'Lic. Gabriela Herrera León', roleTitle: 'Apoderada Legal · IARE Occidente', sealCode: 'IARE-LEG-001' },
  { id: 'rep-leg-10', representativeName: 'Lic. Alejandro Morales Ríos', roleTitle: 'Apoderado Legal · Distribución IARE', sealCode: 'IARE-LEG-002' },
  { id: 'rep-leg-11', representativeName: 'Lic. Beatriz Vázquez Luna', roleTitle: 'Apoderada Legal · IARE Contratos IMSS', sealCode: 'IARE-LEG-003' },
  { id: 'rep-leg-12', representativeName: 'Lic. César Romero Aguilar', roleTitle: 'Apoderado Legal · IMSS-Bienestar', sealCode: 'PISA-LEG-006' },
  { id: 'rep-leg-13', representativeName: 'Lic. Daniela Ortega Silva', roleTitle: 'Apoderada Legal · DIMESA', sealCode: 'DIM-LEG-001' },
  { id: 'rep-leg-14', representativeName: 'Lic. Enrique Chávez Guzmán', roleTitle: 'Apoderado Legal · Distribución DIMESA', sealCode: 'DIM-LEG-002' },
  { id: 'rep-leg-15', representativeName: 'Lic. Fabiola Méndez Rojas', roleTitle: 'Apoderada Legal · DIMESA Control Documental', sealCode: 'DIM-LEG-003' },
  { id: 'rep-leg-16', representativeName: 'Lic. Gerardo Ponce Lozano', roleTitle: 'Apoderado Legal · TECNOMED', sealCode: 'TEC-LEG-001' },
  { id: 'rep-leg-17', representativeName: 'Lic. Hilda Serrano Bautista', roleTitle: 'Apoderada Legal · Distribución TECNOMED', sealCode: 'TEC-LEG-002' },
  { id: 'rep-leg-18', representativeName: 'Lic. Iván Delgado Fuentes', roleTitle: 'Apoderado Legal · SAFE Especializados', sealCode: 'SAFE-LEG-001' },
  { id: 'rep-leg-19', representativeName: 'Lic. Jimena Cortés Navarro', roleTitle: 'Apoderada Legal · Distribución SAFE', sealCode: 'SAFE-LEG-002' },
  { id: 'rep-leg-20', representativeName: 'Lic. Karina Paredes Soto', roleTitle: 'Apoderada Legal · Sanefro / Suplente', sealCode: 'SNF-LEG-001' },
];

export const DEFAULT_CENTERS: UpsertSapCenter[] = [
  { code: 'DN16', name: 'Almacén General PiSA Texcoco · AG01 / DT01 / NC01 / RF01', societyName: 'PISA', erpSystem: 'ECC', representativeId: 'rep-leg-01' },
  { code: '1093', name: 'Almacén PiSA Tlajomulco · AG01 / DT01 / NC01 / RF01', societyName: 'PISA', erpSystem: 'S/4HANA', representativeId: 'rep-leg-02' },
  { code: 'DA23', name: 'Almacén General AMSA · AG01 / DT01 / NC01 / RF01', societyName: 'AMSA', erpSystem: 'ECC', representativeId: 'rep-leg-05' },
  { code: '1163', name: 'Almacén General Dist. AMSA · AG01 / NC01 / DT01 / RF01', societyName: 'AMSA', erpSystem: 'S/4HANA', representativeId: 'rep-leg-06' },
  { code: 'DF03', name: 'Almacén General IARE · AG01 / DT01 / NC01 / RF01', societyName: 'IARE', erpSystem: 'ECC', representativeId: 'rep-leg-09' },
  { code: '3501', name: 'Almacén General Dist. IARE · AG01 / NC01 / DT01 / RF01', societyName: 'IARE', erpSystem: 'S/4HANA', representativeId: 'rep-leg-10' },
  { code: 'MN02', name: 'Almacén General DIMESA · AG01 / DT01 / NC01 / RF01', societyName: 'DIMESA', erpSystem: 'ECC', representativeId: 'rep-leg-13' },
  { code: '3001', name: 'Almacén General Dist. DIMESA · AG01 / NC01 / DT01 / RF01', societyName: 'DIMESA', erpSystem: 'S/4HANA', representativeId: 'rep-leg-14' },
  { code: 'TM01', name: 'Almacén General TECNOMED · AG01 / DT01 / NC01 / RF01', societyName: 'TECNOMED', erpSystem: 'ECC', representativeId: 'rep-leg-16' },
  { code: '3601', name: 'Almacén General Dist. TECNOMED · AG01 / NC01 / DT01 / RF01', societyName: 'TECNOMED', erpSystem: 'S/4HANA', representativeId: 'rep-leg-17' },
  { code: 'SF01', name: 'Almacén General SAFE · AG01 / DT01 / NC01 / RF01', societyName: 'SAFE', erpSystem: 'ECC', representativeId: 'rep-leg-18' },
  { code: '3701', name: 'Almacén General Dist. SAFE · AG01 / NC01 / DT01 / RF01', societyName: 'SAFE', erpSystem: 'S/4HANA', representativeId: 'rep-leg-19' },
];

export function getDefaultUsers() {
  const password = process.env.SEED_DEFAULT_PASSWORD;
  if (!password || password.trim().length < 12) {
    throw new Error('SEED_DEFAULT_PASSWORD must be set and contain at least 12 characters to create initial users.');
  }

  return [
    { username: 'operador', name: 'Laura Méndez (PiSA Texcoco)', password },
    { username: 'texcoco', name: 'Carlos Contreras (PiSA Texcoco)', password },
  ];
}

export const DEFAULT_ADDRESSES = [
  {
    sapClientId: '0001004290',
    hospitalName: 'HOSPITAL GENERAL REGIONAL NO. 196 IMSS ECATEPEC',
    sapAddressRef: 'Av. Central S/N, Ecatepec de Morelos, Edo. de México (SAP)',
    overrideAddress:
      'Av. Central Carlos Hank González Km 12.5, Puerta 3 Andén Farmacia, CP 55100, Ecatepec de Morelos, Edo. de México',
  },
  {
    sapClientId: '0001005102',
    hospitalName: 'ALMACÉN ESTATAL IMSS-BIENESTAR ESTADO DE MÉXICO',
    sapAddressRef: 'Carretera Toluca-México Km 42, Lerma, Edo. de México (SAP)',
    overrideAddress:
      'Parque Industrial Toluca 2000, Nave 7B Recepción Insumos Médicos, CP 50233, Toluca, Edo. de México',
  },
];
