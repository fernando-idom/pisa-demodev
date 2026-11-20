import type { ShiftCode } from '@pisa/shared';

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

export const DEFAULT_SHIFTS: Array<{
  shiftCode: ShiftCode;
  label: string;
  schedule: string;
  representativeName: string;
  roleTitle: string;
  notaryPower: string;
  sealCode: string;
  isActive: boolean;
}> = [
  {
    shiftCode: 'MATUTINO',
    label: 'Turno Matutino',
    schedule: '06:00 - 14:00 hrs',
    representativeName: 'Lic. Ana Torres Villalobos',
    roleTitle: 'Apoderada Legal · PiSA Texcoco',
    notaryPower: 'Escritura Pública No. 48,215 ante Notario 12',
    sealCode: 'PISA-TXC-MAT-771',
    isActive: true,
  },
  {
    shiftCode: 'VESPERTINO',
    label: 'Turno Vespertino',
    schedule: '14:00 - 22:00 hrs',
    representativeName: 'Lic. Ricardo Peña Ortiz',
    roleTitle: 'Apoderado Legal · Despacho Hospitalario',
    notaryPower: 'Escritura Pública No. 47,980 ante Notario 8',
    sealCode: 'PISA-TXC-VES-419',
    isActive: false,
  },
  {
    shiftCode: 'NOCTURNO',
    label: 'Turno Nocturno',
    schedule: '22:00 - 06:00 hrs',
    representativeName: 'Lic. Mónica Ruiz Cárdenas',
    roleTitle: 'Apoderada Legal · Embarques Nocturno',
    notaryPower: 'Escritura Pública No. 49,002 ante Notario 12',
    sealCode: 'PISA-TXC-NOC-102',
    isActive: false,
  },
];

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
