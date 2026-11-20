import { Global, Module } from '@nestjs/common';
import { DataStoreService } from './datastore.service';

@Global()
@Module({
  providers: [DataStoreService],
  exports: [DataStoreService],
})
export class DbModule {}
