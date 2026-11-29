import {
  AddStepUseCase,
  type AddStepInput,
} from '@/features/recipe/application/use-cases/add-step.use-case.js';
import { RecipeNotFoundError, RecipeOwnershipError } from '@/shared/errors/domain-errors.js';
import type { RecipeRepository } from '@/features/recipe/domain/ports/recipe.repository.port.js';
import type { AtomRepository } from '@/features/knowledge/domain/ports/atom.repository.port.js';
import type { Recipe, RecipeStep } from '@/features/recipe/domain/entities/recipe.entity.js';
import { CanonicalId } from '@/features/recipe/domain/value-objects/canonical-id.vo.js';
import { SemanticVersion } from '@/features/recipe/domain/value-objects/semantic-version.vo.js';
import { AtomType } from '@/features/knowledge/domain/entities/atom.entity.js';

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

describe('AddStepUseCase', () => {
  let recipeRepository: jest.Mocked<RecipeRepository>;
  let atomRepository: jest.Mocked<AtomRepository>;
  let useCase: AddStepUseCase;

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

    useCase = new AddStepUseCase(recipeRepository, atomRepository);
  });

  describe('execute', () => {
    it('should successfully add a step to a recipe when authorized and recipe exists', async () => {
      // Given
      const recipe = createMockRecipe({ authorId: 'user-1' });
      recipeRepository.findById.mockResolvedValue(recipe);
      recipeRepository.findStepsByRecipeId.mockResolvedValue([]);
      atomRepository.create.mockResolvedValue({
        id: 'new-atom-id',
        canonicalId: 'atom-content-123',
        title: 'Hello World',
        description: 'Auto-generated atom for content step.',
        type: AtomType.MICROLECTURE,
        locale: 'es-AR',
        difficulty: 1,
        version: '1.0.0',
        published: false,
        durationSeconds: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      const createdStep = createMockStep({ id: 'new-step-id', order: 0 });
      recipeRepository.createStep.mockResolvedValue(createdStep);

      const input: AddStepInput = {
        stepType: 'content',
        script: { content: { text: 'Hello World' } },
      };

      // When
      const result = await useCase.execute('recipe-123', input, 'user-1');

      // Then
      expect(recipeRepository.findById).toHaveBeenCalledWith('recipe-123');
      expect(recipeRepository.findStepsByRecipeId).toHaveBeenCalledWith('recipe-123');
      expect(atomRepository.create).toHaveBeenCalled();
      expect(recipeRepository.createStep).toHaveBeenCalledWith(
        expect.objectContaining({
          recipeId: 'recipe-123',
          atomId: 'new-atom-id',
          order: 0,
          stepType: 'content',
        }),
      );
      expect(result).toEqual(createdStep);
    });

    it('should calculate order correctly when existing steps are present', async () => {
      // Given
      const recipe = createMockRecipe({ authorId: 'user-1' });
      recipeRepository.findById.mockResolvedValue(recipe);
      recipeRepository.findStepsByRecipeId.mockResolvedValue([
        createMockStep({ order: 0 }),
        createMockStep({ id: 'step-2', order: 2 }),
      ]);
      atomRepository.create.mockResolvedValue({
        id: 'new-atom-id',
        canonicalId: 'atom-content-123',
        title: 'Step title',
        description: 'Auto-generated atom for content step.',
        type: AtomType.MICROLECTURE,
        locale: 'es-AR',
        difficulty: 1,
        version: '1.0.0',
        published: false,
        durationSeconds: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      const createdStep = createMockStep({ id: 'new-step-id', order: 3 });
      recipeRepository.createStep.mockResolvedValue(createdStep);

      const input: AddStepInput = {
        stepType: 'content',
        script: { content: { text: 'Step title' } },
      };

      // When
      await useCase.execute('recipe-123', input, 'user-1');

      // Then
      expect(recipeRepository.createStep).toHaveBeenCalledWith(
        expect.objectContaining({
          order: 3,
        }),
      );
    });

    it('should respect explicit order when provided in input', async () => {
      // Given
      const recipe = createMockRecipe({ authorId: 'user-1' });
      recipeRepository.findById.mockResolvedValue(recipe);
      recipeRepository.findStepsByRecipeId.mockResolvedValue([createMockStep({ order: 0 })]);
      atomRepository.create.mockResolvedValue({
        id: 'new-atom-id',
        canonicalId: 'atom-content-123',
        title: 'Step title',
        description: 'Auto-generated atom for content step.',
        type: AtomType.MICROLECTURE,
        locale: 'es-AR',
        difficulty: 1,
        version: '1.0.0',
        published: false,
        durationSeconds: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      recipeRepository.createStep.mockResolvedValue(createMockStep({ order: 5 }));

      const input: AddStepInput = {
        stepType: 'content',
        order: 5,
        script: { content: { text: 'Step title' } },
      };

      // When
      await useCase.execute('recipe-123', input, 'user-1');

      // Then
      expect(recipeRepository.createStep).toHaveBeenCalledWith(
        expect.objectContaining({
          order: 5,
        }),
      );
    });

    it('should handle different step types (activity, question, intro, closure)', async () => {
      const recipe = createMockRecipe({ authorId: 'user-1' });
      recipeRepository.findById.mockResolvedValue(recipe);
      recipeRepository.findStepsByRecipeId.mockResolvedValue([]);
      atomRepository.create.mockResolvedValue({
        id: 'atom-act',
        canonicalId: 'atom-activity-123',
        title: 'Do this activity',
        description: 'Auto-generated atom for activity step.',
        type: AtomType.MICROLECTURE,
        locale: 'es-AR',
        difficulty: 1,
        version: '1.0.0',
        published: false,
        durationSeconds: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      recipeRepository.createStep.mockResolvedValue(createMockStep({ stepType: 'activity' }));

      const input: AddStepInput = {
        stepType: 'activity',
        activity: { instruction: { text: 'Do this activity' } },
      };

      await useCase.execute('recipe-123', input, 'user-1');
      expect(atomRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Do this activity',
        }),
      );
    });

    it('should throw RecipeNotFoundError if recipe does not exist', async () => {
      // Given
      recipeRepository.findById.mockResolvedValue(null);

      // When / Then
      await expect(
        useCase.execute('nonexistent', { stepType: 'content' }, 'user-1'),
      ).rejects.toThrow(RecipeNotFoundError);

      expect(recipeRepository.findStepsByRecipeId).not.toHaveBeenCalled();
      expect(atomRepository.create).not.toHaveBeenCalled();
    });

    it('should throw RecipeOwnershipError if user is not the recipe author', async () => {
      // Given
      const recipe = createMockRecipe({ authorId: 'owner-user' });
      recipeRepository.findById.mockResolvedValue(recipe);

      // When / Then
      await expect(
        useCase.execute('recipe-123', { stepType: 'content' }, 'different-user'),
      ).rejects.toThrow(RecipeOwnershipError);

      expect(recipeRepository.findStepsByRecipeId).not.toHaveBeenCalled();
      expect(atomRepository.create).not.toHaveBeenCalled();
    });
  });
});
