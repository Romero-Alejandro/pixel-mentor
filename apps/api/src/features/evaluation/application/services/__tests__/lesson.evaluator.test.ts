import { LessonEvaluatorUseCase } from '@/features/evaluation/application/services/lesson.evaluator.js';
import { EVALUATION_OUTCOME } from '@/features/evaluation/domain/entities/evaluation-types.js';
import type { ILLMClient } from '@/shared/llm/client.port.js';
import type { ISafePromptBuilder } from '@/features/prompt/domain/ports/safe-prompt-builder.interface.js';
import type { ISchemaValidator } from '@/features/evaluation/domain/ports/schema-validator.port.js';
import { SchemaValidationError } from '@/shared/errors/schema-validation.error.js';
import { z } from 'zod';

// Mock logger
jest.mock('@/shared/logger/logger.js', () => ({
  createLogger: jest.fn(() => ({
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  })),
}));

describe('LessonEvaluatorUseCase (T2 coverage tests)', () => {
  let mockLLMClient: jest.Mocked<ILLMClient>;
  let mockPromptBuilder: jest.Mocked<ISafePromptBuilder>;
  let mockSchemaValidator: jest.Mocked<ISchemaValidator<unknown>>;
  let evaluator: LessonEvaluatorUseCase;

  const validRequest = {
    studentAnswer: '   Las plantas usan   la luz del sol para alimentarse.   ',
    questionText: '¿Qué es la fotosíntesis?',
    teacherConfig: {
      centralTruth: 'La fotosíntesis es el proceso...',
      requiredKeywords: ['luz solar'],
      maxScore: 10,
    },
    lessonContext: {
      subject: 'Ciencias',
      gradeLevel: '3er grado',
      topic: 'Plantas',
    },
    studentProfile: {
      name: 'Ana',
    },
  };

  beforeEach(() => {
    mockLLMClient = {
      executePrompt: jest.fn(),
    };
    mockPromptBuilder = {
      setTemplate: jest.fn().mockReturnThis(),
      setValues: jest.fn().mockReturnThis(),
      build: jest.fn().mockReturnValue('mocked-prompt'),
      reset: jest.fn().mockReturnThis(),
    };
    mockSchemaValidator = {
      validate: jest.fn((rawInput: unknown, _schema: unknown) =>
        typeof rawInput === 'string' ? JSON.parse(rawInput) : rawInput,
      ) as jest.MockedFunction<ISchemaValidator<unknown>['validate']>,
    };
    evaluator = new LessonEvaluatorUseCase(mockLLMClient, mockPromptBuilder, mockSchemaValidator);
  });

  describe('constructor validation', () => {
    it('throws when LLM client is missing', () => {
      expect(
        () =>
          new LessonEvaluatorUseCase(
            null as unknown as ILLMClient,
            mockPromptBuilder,
            mockSchemaValidator,
          ),
      ).toThrow(/LLM client is required/);
    });

    it('throws when prompt builder is missing', () => {
      expect(
        () =>
          new LessonEvaluatorUseCase(
            mockLLMClient,
            null as unknown as ISafePromptBuilder,
            mockSchemaValidator,
          ),
      ).toThrow(/Prompt builder is required/);
    });

    it('throws when schema validator is missing', () => {
      expect(
        () =>
          new LessonEvaluatorUseCase(
            mockLLMClient,
            mockPromptBuilder,
            null as unknown as ISchemaValidator<unknown>,
          ),
      ).toThrow(/Schema validator is required/);
    });
  });

  describe('3-step evaluation flow', () => {
    it('successfully executes extractConcepts, classify, and generateFeedback steps and returns positive feedback', async () => {
      mockLLMClient.executePrompt
        .mockResolvedValueOnce(JSON.stringify({ ideas: ['Las plantas usan luz solar'] }))
        .mockResolvedValueOnce(
          JSON.stringify({
            outcome: EVALUATION_OUTCOME.INTUITIVE_CORRECT,
            score: 10,
            justification: 'El estudiante comprende el concepto fundamental.',
            languageComplexity: 'simple',
            confidence: 0.95,
          }),
        )
        .mockResolvedValueOnce(
          JSON.stringify({
            feedback:
              '¡Excelente trabajo Ana! Entendiste muy bien cómo las plantas usan la luz del sol.',
          }),
        );

      const result = await evaluator.evaluate(validRequest);

      expect(mockLLMClient.executePrompt).toHaveBeenCalledTimes(3);
      expect(result).toEqual({
        outcome: EVALUATION_OUTCOME.INTUITIVE_CORRECT,
        score: 10,
        feedback:
          '¡Excelente trabajo Ana! Entendiste muy bien cómo las plantas usan la luz del sol.',
        improvementSuggestion: undefined,
        confidence: 0.95,
      });
    });

    it('normalizes student answer input (trims and collapses whitespace)', async () => {
      mockLLMClient.executePrompt
        .mockResolvedValueOnce(JSON.stringify({ ideas: ['idea'] }))
        .mockResolvedValueOnce(
          JSON.stringify({
            outcome: EVALUATION_OUTCOME.CONCEPTUALLY_CORRECT,
            score: 10,
            justification: 'Bien',
            languageComplexity: 'simple',
            confidence: 0.9,
          }),
        )
        .mockResolvedValueOnce(
          JSON.stringify({
            feedback: '¡Muy bien!',
          }),
        );

      await evaluator.evaluate(validRequest);

      // Verify first LLM call (extractConcepts) received normalized student answer
      const firstCallPrompt = mockLLMClient.executePrompt.mock.calls[0][0];
      expect(firstCallPrompt).toContain('Las plantas usan la luz del sol para alimentarse.');
      expect(firstCallPrompt).not.toContain('   Las plantas');
    });

    it('ensures feedback starts positively if LLM response does not begin with a positive starter', async () => {
      mockLLMClient.executePrompt
        .mockResolvedValueOnce(JSON.stringify({ ideas: ['idea'] }))
        .mockResolvedValueOnce(
          JSON.stringify({
            outcome: EVALUATION_OUTCOME.PARTIALLY_CORRECT,
            score: 5,
            justification: 'Parcial',
            languageComplexity: 'simple',
            confidence: 0.8,
          }),
        )
        .mockResolvedValueOnce(
          JSON.stringify({
            feedback: 'puedes repasar un poco más.',
          }),
        );

      const result = await evaluator.evaluate(validRequest);

      expect(result.feedback).toBe('¡Buen esfuerzo! puedes repasar un poco más.');
    });

    it('uses fallback feedback if LLM generated feedback is empty or whitespace', async () => {
      mockLLMClient.executePrompt
        .mockResolvedValueOnce(JSON.stringify({ ideas: ['idea'] }))
        .mockResolvedValueOnce(
          JSON.stringify({
            outcome: EVALUATION_OUTCOME.PARTIALLY_CORRECT,
            score: 5,
            justification: 'Parcial',
            languageComplexity: 'simple',
            confidence: 0.8,
          }),
        )
        .mockResolvedValueOnce(
          JSON.stringify({
            feedback: '   ',
          }),
        );

      const result = await evaluator.evaluate(validRequest);

      // Falls back to getRandomEncouragement() which is one of ENCOURAGING_MESSAGES
      expect(typeof result.feedback).toBe('string');
      expect(result.feedback.trim().length).toBeGreaterThan(0);
    });
  });

  describe('error handling and fallbacks', () => {
    it('returns fallback evaluation result when LLM client throws an error', async () => {
      mockLLMClient.executePrompt.mockRejectedValue(new Error('LLM Service down'));

      const result = await evaluator.evaluate(validRequest);

      expect(result.outcome).toBe(EVALUATION_OUTCOME.CONCEPTUAL_ERROR);
      expect(result.score).toBe(0);
      expect(result.confidence).toBe(0);
      expect(result.feedback).toContain('¡Sigue intentando! Hubo un pequeño problema al evaluar');
    });

    it('returns fallback result when schema validation fails (non-SchemaValidationError)', async () => {
      mockLLMClient.executePrompt.mockResolvedValue('not-json');
      mockSchemaValidator.validate.mockImplementation(() => {
        throw new Error('JSON parse error');
      });

      const result = await evaluator.evaluate(validRequest);

      expect(result.outcome).toBe(EVALUATION_OUTCOME.CONCEPTUAL_ERROR);
      expect(result.score).toBe(0);
    });

    it('returns fallback result when SchemaValidationError occurs', async () => {
      mockLLMClient.executePrompt.mockResolvedValue('invalid-schema-output');
      mockSchemaValidator.validate.mockImplementation(() => {
        throw new SchemaValidationError(new z.ZodError([]));
      });

      const result = await evaluator.evaluate(validRequest);

      // handleError catches any error (including SchemaValidationError in evaluate try/catch) and returns fallback
      expect(result.outcome).toBe(EVALUATION_OUTCOME.CONCEPTUAL_ERROR);
    });
  });
});
