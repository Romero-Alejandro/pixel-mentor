import {
  UpdateStepUseCase,
  type UpdateStepInput,
} from '@/features/recipe/application/use-cases/update-step.use-case.js';
import {
  RecipeNotFoundError,
  RecipeOwnershipError,
  StepNotFoundError,
} from '@/shared/errors/domain-errors.js';
import type { RecipeRepository } from '@/features/recipe/domain/ports/recipe.repository.port.js';
import type { AtomRepository } from '@/features/knowledge/domain/ports/atom.repository.port.js';
import type { Recipe, RecipeStep } from '@/features/recipe/domain/entities/recipe.entity.js';
import { CanonicalId } from '@/features/recipe/domain/value-objects/canonical-id.vo.js';
import { SemanticVersion } from '@/features/recipe/domain/value-objects/semantic-version.vo.js';
import { AtomType, type Atom } from '@/features/knowledge/domain/entities/atom.entity.js';

const createMockRecipe = (overrides: Partial<Recipe> = {}): Recipe => ({
  id: 'recipe-123',
  canonicalId: CanonicalId.create('test-recipe'),
  title: 'Test Recipe',
  description: 'A test recipe description',
  version: SemanticVersion.parse('1.0.0'),
  published: false,
  authorId: 'user-1',
  createdAt: new Date(),
  updatedAt: new Date(),
  steps: [],
  ...overrides,
});

const createMockStep = (overrides: Partial<RecipeStep> = {}): RecipeStep => ({
  id: 'step-123',
  recipeId: 'recipe-123',
  atomId: 'atom-123',
  order: 0,
  stepType: 'content',
  script: { content: { text: 'Hello World' } },
  createdAt: new Date(),
  ...overrides,
});

describe('UpdateStepUseCase', () => {
  let recipeRepository: jest.Mocked<RecipeRepository>;
  let atomRepository: jest.Mocked<AtomRepository>;
  let useCase: UpdateStepUseCase;

  beforeEach(() => {
    recipeRepository = {
      findById: jest.fn(),
      findByIdWithSteps: jest.fn(),
      findAll: jest.fn(),
      findPublished: jest.fn(),
      findByUserId: jest.fn(),
      findByUserIdAndPublished: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      findStepsByRecipeId: jest.fn(),
      findStepsWithContent: jest.fn(),
      createStep: jest.fn(),
      updateStep: jest.fn(),
      deleteStep: jest.fn(),
      findStepById: jest.fn(),
      reorderSteps: jest.fn(),
    };

    atomRepository = {
      findById: jest.fn(),
      findByCanonicalId: jest.fn(),
      findAll: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      findOptionsByAtomId: jest.fn(),
      createOption: jest.fn(),
      findCompetenciesByAtomId: jest.fn(),
      linkCompetency: jest.fn(),
    };

    useCase = new UpdateStepUseCase(recipeRepository, atomRepository);
  });

  describe('execute', () => {
    it('should successfully update a step when authorized and step/recipe exist', async () => {
      // Given
      const existingStep = createMockStep({
        id: 'step-123',
        recipeId: 'recipe-123',
        atomId: 'atom-123',
      });
      const recipe = createMockRecipe({ id: 'recipe-123', authorId: 'user-1' });

      recipeRepository.findStepById.mockResolvedValue(existingStep);
      recipeRepository.findById.mockResolvedValue(recipe);
      atomRepository.update.mockResolvedValue({
        id: 'atom-123',
        canonicalId: 'atom-canonical',
        title: 'Updated Atom',
        type: AtomType.MICROLECTURE,
        locale: 'es-AR',
        difficulty: 1,
        version: '1.0.0',
        published: false,
        durationSeconds: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      } as unknown as Atom);

      const updatedStep = createMockStep({
        id: 'step-123',
        order: 1,
        script: { content: { text: 'Updated Text' } },
      });
      recipeRepository.updateStep.mockResolvedValue(updatedStep);

      const input: UpdateStepInput = {
        order: 1,
        script: { content: { text: 'Updated Text' } },
      };

      // When
      const result = await useCase.execute('step-123', input, 'user-1');

      // Then
      expect(recipeRepository.findStepById).toHaveBeenCalledWith('step-123');
      expect(recipeRepository.findById).toHaveBeenCalledWith('recipe-123');
      expect(atomRepository.update).toHaveBeenCalledWith(
        'atom-123',
        expect.objectContaining({
          content: expect.any(Object),
        }),
      );
      expect(recipeRepository.updateStep).toHaveBeenCalledWith(
        'step-123',
        expect.objectContaining({
          order: 1,
          atomId: 'atom-123',
          stepType: 'content',
        }),
      );
      expect(result).toEqual(updatedStep);
    });

    it('should throw StepNotFoundError if step does not exist', async () => {
      // Given
      recipeRepository.findStepById.mockResolvedValue(null);

      // When / Then
      await expect(useCase.execute('nonexistent-step', { order: 1 }, 'user-1')).rejects.toThrow(
        StepNotFoundError,
      );

      expect(recipeRepository.findById).not.toHaveBeenCalled();
    });

    it('should throw RecipeNotFoundError if associated recipe does not exist', async () => {
      // Given
      const existingStep = createMockStep({ recipeId: 'missing-recipe' });
      recipeRepository.findStepById.mockResolvedValue(existingStep);
      recipeRepository.findById.mockResolvedValue(null);

      // When / Then
      await expect(useCase.execute('step-123', { order: 1 }, 'user-1')).rejects.toThrow(
        RecipeNotFoundError,
      );
    });

    it('should throw RecipeOwnershipError if user is not recipe author', async () => {
      // Given
      const existingStep = createMockStep({ recipeId: 'recipe-123' });
      const recipe = createMockRecipe({ id: 'recipe-123', authorId: 'owner-user' });

      recipeRepository.findStepById.mockResolvedValue(existingStep);
      recipeRepository.findById.mockResolvedValue(recipe);

      // When / Then
      await expect(useCase.execute('step-123', { order: 1 }, 'hacker-user')).rejects.toThrow(
        RecipeOwnershipError,
      );

      expect(recipeRepository.updateStep).not.toHaveBeenCalled();
    });
  });
});
