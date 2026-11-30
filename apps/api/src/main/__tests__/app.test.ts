import request from 'supertest';
import type pino from 'pino';
import { createApp, type AppDependencies } from '@/main/app.js';
import type { Config } from '@/shared/config/index.js';

describe('App Integration Tests (app.ts)', () => {
  const mockConfig: Config = {
    NODE_ENV: 'test',
    PORT: 3000,
    HOST: 'localhost',
    CORS_ORIGIN: 'http://localhost:3000',
    REQUEST_TIMEOUT_MS: 30000,
    RATE_LIMIT_WINDOW_MS: 900000,
    RATE_LIMIT_MAX: 100,
    TTS_PROVIDER: 'google-free',
    E2E_MODE: true,
  } as unknown as Config;

  const mockLogger = {
    info: () => {},
    error: () => {},
    warn: () => {},
    debug: () => {},
    child: () => mockLogger,
  } as unknown as pino.Logger;

  const mockAuth = {
    verifyTokenUseCase: { execute: async () => ({ id: 'u1', role: 'STUDENT' }) },
  } as unknown as AppDependencies['auth'];
  const mockRecipe = {
    recipeAIService: {},
    getRecipeUseCase: {},
    listRecipesUseCase: {},
    createRecipeUseCase: {},
    updateRecipeUseCase: {},
    deleteRecipeUseCase: {},
    addStepUseCase: {},
    updateStepUseCase: {},
    deleteStepUseCase: {},
    reorderStepsUseCase: {},
    questionAnsweringUseCase: {},
  } as unknown as AppDependencies['recipe'];
  const mockSession = {} as unknown as AppDependencies['session'];
  const mockGamification = {} as unknown as AppDependencies['gamification'];
  const mockClass = {
    classService: {},
    classLessonRepository: {},
    classAIService: {},
    classTemplateService: {},
  } as unknown as AppDependencies['class'];
  const mockTts = {
    ttsService: { synthesize: async () => Buffer.from('audio') },
  } as unknown as AppDependencies['tts'];
  const mockGroup = {
    groupService: {},
    contentAccessService: {},
  } as unknown as AppDependencies['group'];
  const mockClinical = { clinicalCalculatorService: {} } as unknown as AppDependencies['clinical'];
  const mockOrchestrateUseCase = {} as unknown as AppDependencies['orchestrateUseCase'];
  const mockStartRecipeUseCase = {} as unknown as AppDependencies['startRecipeUseCase'];
  const mockLessonCompletionService = {} as unknown as AppDependencies['lessonCompletionService'];

  const createTestApp = (configOverrides: Partial<Config> = {}) => {
    return createApp({
      config: { ...mockConfig, ...configOverrides },
      logger: mockLogger,
      auth: mockAuth,
      recipe: mockRecipe,
      session: mockSession,
      gamification: mockGamification,
      class: mockClass,
      tts: mockTts,
      group: mockGroup,
      clinical: mockClinical,
      orchestrateUseCase: mockOrchestrateUseCase,
      startRecipeUseCase: mockStartRecipeUseCase,
      lessonCompletionService: mockLessonCompletionService,
    });
  };

  it('should wire security headers, request ID header, and CORS headers', async () => {
    const app = createTestApp();
    const res = await request(app).get('/api').set('Origin', 'http://localhost:3000');

    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBeDefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(res.body).toEqual({
      name: 'Pixel Mentor API',
      version: '1.0.0',
      status: 'running',
    });
  });

  it('should configure trust proxy when TRUST_PROXY is defined and respect X-Forwarded-For', async () => {
    let capturedIp: string | undefined;
    const spyLogger = {
      ...mockLogger,
      child: jest.fn().mockImplementation((bindings: unknown) => {
        if (bindings && typeof bindings === 'object' && 'ip' in bindings) {
          capturedIp = (bindings as { ip?: string }).ip;
        }
        return mockLogger;
      }),
    } as unknown as pino.Logger;

    const app = createApp({
      config: { ...mockConfig, TRUST_PROXY: '1' },
      logger: spyLogger,
      auth: mockAuth,
      recipe: mockRecipe,
      session: mockSession,
      gamification: mockGamification,
      class: mockClass,
      tts: mockTts,
      group: mockGroup,
      clinical: mockClinical,
      orchestrateUseCase: mockOrchestrateUseCase,
      startRecipeUseCase: mockStartRecipeUseCase,
      lessonCompletionService: mockLessonCompletionService,
    });

    const res = await request(app).get('/api').set('X-Forwarded-For', '203.0.113.195');

    expect(res.status).toBe(200);
    expect(app.get('trust proxy')).toBe(1);
    expect(capturedIp).toBe('203.0.113.195');
  });

  it('should not trust X-Forwarded-For when TRUST_PROXY is undefined', async () => {
    let capturedIp: string | undefined;
    const spyLogger = {
      ...mockLogger,
      child: jest.fn().mockImplementation((bindings: unknown) => {
        if (bindings && typeof bindings === 'object' && 'ip' in bindings) {
          capturedIp = (bindings as { ip?: string }).ip;
        }
        return mockLogger;
      }),
    } as unknown as pino.Logger;

    const app = createApp({
      config: { ...mockConfig, TRUST_PROXY: undefined },
      logger: spyLogger,
      auth: mockAuth,
      recipe: mockRecipe,
      session: mockSession,
      gamification: mockGamification,
      class: mockClass,
      tts: mockTts,
      group: mockGroup,
      clinical: mockClinical,
      orchestrateUseCase: mockOrchestrateUseCase,
      startRecipeUseCase: mockStartRecipeUseCase,
      lessonCompletionService: mockLessonCompletionService,
    });

    const res = await request(app).get('/api').set('X-Forwarded-For', '203.0.113.195');

    expect(res.status).toBe(200);
    expect(app.get('trust proxy')).toBe(false);
    expect(['127.0.0.1', '::ffff:127.0.0.1', '::1']).toContain(capturedIp);
  });

  it('should respond to health endpoint', async () => {
    const app = createTestApp();
    const res = await request(app).get('/health');
    // Health endpoint returns 200 or 503 depending on database connectivity; check that it responds
    expect([200, 503]).toContain(res.status);
  });
});
