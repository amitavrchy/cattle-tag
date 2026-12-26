import { Module } from '@nestjs/common';
import { TagsController } from './modules/tags.controller';
import { TagsService } from './modules/tags.service';
import { BillingModule } from './platform/billing';
import { PlatformModule } from './platform/platform.module';

@Module({ imports: [PlatformModule, BillingModule], controllers: [TagsController], providers: [TagsService] })
export class AppModule {}
