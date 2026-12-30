import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { apiReference } from '@scalar/nestjs-api-reference';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { AppRootModule } from './app-root.module';
import { ProblemDetailsFilter } from './common/problem-details.filter';
import { loadEnv } from './config/env';

async function bootstrap(): Promise<void> {
  const env = loadEnv(process.env);

  const app = await NestFactory.create(AppRootModule, { bufferLogs: true });

  // Logs estructurados con request-id (ADR 0014/0016).
  app.useLogger(app.get(Logger));

  app.use(helmet());

  // Cookies httpOnly de sesión (ADR 0016): sin cookie-parser la API no puede
  // leer fatima-access / fatima-refresh.
  app.use(cookieParser());

  // CORS con lista explícita de origen (ADR 0015); nunca comodín con credenciales.
  app.enableCors({
    origin: [env.WEB_ORIGIN],
    credentials: true,
  });

  // Prefijo global de versionado por URL (ADR 0014).
  app.setGlobalPrefix('api/v1');

  app.useGlobalFilters(app.get(ProblemDetailsFilter));

  // OpenAPI es la fuente de verdad; Scalar se monta solo en dev (ADR 0014).
  // Se registra como middleware Express (no ruta Nest), por lo que el
  // JwtAuthGuard global (APP_GUARD) no lo alcanza: sigue público por diseño (S8).
  const config = new DocumentBuilder()
    .setTitle('Gestión Escolar Fátima — API')
    .setDescription(
      'API del piloto de gestión escolar (módulo de Computación). Autenticación por DNI con JWT de acceso y refresh revocable (ADR 0016).',
    )
    .setVersion('0.1.0')
    .addTag('Health')
    .addTag('Estructura')
    .addTag('Legajos')
    .addTag(
      'Curso',
      'Libro de aula y clases: bloque → unidad → temas (la unidad filtra los temas).',
    )
    .addTag('Programa', 'Programa anual: bloques → unidades → temas (docente dueño del programa).')
    .addTag(
      'Saberes',
      'Saberes del programa anual vinculados a uno o más temas (tema_saber) con un único seguimiento por (matrícula, comisión_saber). nodalMinimo = saber prioritario (antes «nodal mínimo»); la API lo expone también con el alias prioritario.',
    )
    .addTag(
      'Seguimiento',
      'Seguimiento por alumno y vista de trayectoria (bloque → unidad → tema → saberes). El campo nodalMinimo (alias prioritario) marca el saber prioritario (antes «nodal mínimo»).',
    )
    .addTag(
      'Registros',
      'Planilla de evaluación: columnas + matriz. El valor de la celda es un código del catálogo valor_nota (saber prioritario = antes «nodal mínimo»).',
    )
    .addTag(
      'Valores de nota',
      'Catálogo valor_nota (S2 de flujo-docente-r211): la escala de la celda de Registros (NE, B, MB, OP, AUS, 7-10, AP, EXE, LIB), editable por Preceptoría/Administración.',
    )
    .addTag(
      'Cierres',
      'Cierres de informes y cuatrimestres (S5 de flujo-docente-r211): instancias de corte configurables por Preceptoría (4 sembradas + la 5.ª «período complementario»), saberes exigidos por corte (docente), borrador del curso, «PASAR NOTAS A INFORMES DE PRECEPTORÍA» y registro de Preceptoría con auditoría.',
    )
    .addTag('Horario')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  if (env.NODE_ENV === 'development') {
    app.use(
      '/docs',
      apiReference({
        openapiDocument: document,
        title: 'Gestión Escolar Fátima — API',
      }),
    );
  }

  await app.listen(env.API_PORT);
  const logger = app.get(Logger);
  logger.log(`API escuchando en :${String(env.API_PORT)} (env: ${env.NODE_ENV})`);
}

void bootstrap();
