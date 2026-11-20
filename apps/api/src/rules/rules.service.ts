import { Injectable } from '@nestjs/common';
import {
  ALLOWED_PLANT_CODE,
  ALLOWED_PLANT_LABEL,
  type ClientType,
  type DocumentDescriptor,
} from '@pisa/shared';
import { getTemplatesForClient } from '../templates/template-registry';

@Injectable()
export class RulesService {
  resolveForClient(clientType: ClientType): {
    plantCode: string;
    plantName: string;
    clientType: ClientType;
    documents: DocumentDescriptor[];
  } {
    return {
      plantCode: ALLOWED_PLANT_CODE,
      plantName: ALLOWED_PLANT_LABEL,
      clientType,
      documents: getTemplatesForClient(clientType),
    };
  }
}
