import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { CorrelationMiddleware } from './common/correlation.middleware';
import { DbModule } from './db/db.module';
import { HealthModule } from './health/health.module';
import { MaintenanceModule } from './maintenance/maintenance.module';
import { PrintModule } from './print/print.module';
import { RulesModule } from './rules/rules.module';
import { SapModule } from './sap/sap.module';
import { TemplatesModule } from './templates/templates.module';

@Module({
  imports: [
    DbModule,
    AuthModule,
    TemplatesModule,
    RulesModule,
    SapModule,
    MaintenanceModule,
    PrintModule,
    AuditModule,
    HealthModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(CorrelationMiddleware).forRoutes('{*path}');
  }
}
