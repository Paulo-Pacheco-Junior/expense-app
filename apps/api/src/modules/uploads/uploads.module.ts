import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  LocalStorageProvider,
  STORAGE_PROVIDER,
  StorageProvider,
} from '../../config/storage.js';
import { Env } from '../../config/env.js';
import { AuthModule } from '../auth/auth.module.js';
import { UploadsController } from './uploads.controller.js';
import { UploadsService } from './uploads.service.js';

@Module({
  imports: [AuthModule],
  controllers: [UploadsController],
  providers: [
    LocalStorageProvider,
    {
      provide: STORAGE_PROVIDER,
      inject: [ConfigService, LocalStorageProvider],
      useFactory: (
        config: ConfigService<Env, true>,
        localStorage: LocalStorageProvider,
      ): StorageProvider => {
        const provider = config.get('STORAGE_PROVIDER', { infer: true });

        if (provider !== 'local') {
          throw new Error(
            `STORAGE_PROVIDER "${provider}" ainda não implementado. Use "local" em desenvolvimento.`,
          );
        }

        return localStorage;
      },
    },
    UploadsService,
  ],
})
export class UploadsModule {}
