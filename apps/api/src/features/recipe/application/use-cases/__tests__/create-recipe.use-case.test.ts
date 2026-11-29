import { CreateRecipeUseCase } from '@/features/recipe/application/use-cases/create-recipe.use-case.js';
import type { RecipeRepository } from '@/features/recipe/domain/ports/recipe.repository.port.js';
import type { AtomRepository } from '@/features/knowledge/domain/ports/atom.repository.port.js';
import { RecipeValidationError } from '@/shared/errors/domain-errors.js';
import { CanonicalId } from '@/features/recipe/domain/value-objects/canonical-id.vo.js';
import { SemanticVersion } from '@/features/recipe/domain/value-objects/semantic-version.vo.js';
import { ExpectedDuration } from '@/features/recipe/domain/value-objects/expected-duration.vo.js';
import type { Recipe, RecipeStep } from '@/features/recipe/domain/entities/recipe.entity.js';

describe('CreateRecipeUseCase', () => {
  let recipeRepository: jest.Mocked<RecipeRepository>;
  let atomRepository: jest.Mocked<AtomRepository>;
  let useCase: CreateRecipeUseCase;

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

    useCase = new CreateRecipeUseCase(recipeRepository, atomRepository);
  });

  describe('execute', () => {
    it('should throw RecipeValidationError when title is missing or empty', async () => {
      await expect(useCase.execute({ title: '' }, 'user-1')).rejects.toThrow(RecipeValidationError);
      await expect(useCase.execute({ title: '   ' }, 'user-1')).rejects.toThrow(
        RecipeValidationError,
      );
      expect(recipeRepository.create).not.toHaveBeenCalled();
    });

    it('should create a recipe successfully without steps', async () => {
      const mockCreatedRecipe: Recipe = {
        id: 'recipe-123',
        canonicalId: CanonicalId.create('test-recipe'),
        title: 'Test Recipe',
        description: 'A test recipe description',
        expectedDurationMinutes: ExpectedDuration.create(30),
        version: SemanticVersion.parse('1.0.0'),
        published: false,
        authorId: 'user-1',
        createdAt: new Date(),
        updatedAt: new Date(),
        steps: [],
      };

      recipeRepository.create.mockResolvedValue(mockCreatedRecipe);
      recipeRepository.findByIdWithSteps.mockResolvedValue(mockCreatedRecipe);

      const result = await useCase.execute(
        {
          title: 'Test Recipe',
          description: 'A test recipe description',
          expectedDurationMinutes: 30,
        },
        'user-1',
      );

      expect(recipeRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Test Recipe',
          description: 'A test recipe description',
          expectedDurationMinutes: 30,
          authorId: 'user-1',
          published: false,
        }),
      );
      expect(recipeRepository.findByIdWithSteps).toHaveBeenCalledWith('recipe-123');
      expect(result).toEqual(mockCreatedRecipe);
    });

    it('should create a recipe successfully with steps and create atoms for them', async () => {
      const mockCreatedRecipe: Recipe = {
        id: 'recipe-123',
        canonicalId: CanonicalId.create('recipe-with-steps'),
        title: 'Recipe With Steps',
        version: SemanticVersion.parse('1.0.0'),
        published: true,
        moduleId: 'module-1',
        authorId: 'user-1',
        createdAt: new Date(),
        updatedAt: new Date(),
        steps: [],
      };

      const mockAtom = {
        id: 'atom-123',
        canonicalId: 'atom-content-123',
        title: 'Atom content',
        description: 'Auto-generated atom for content step.',
        type: 'MICROLECTURE' as any,
        locale: 'es-AR',
        difficulty: 1,
        version: '1.0.0',
        published: false,
        durationSeconds: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const mockStep: RecipeStep = {
        id: 'step-123',
        recipeId: 'recipe-123',
        atomId: 'atom-123',
        order: 0,
        stepType: 'content',
        script: { content: { text: 'Hello world' } },
        createdAt: new Date(),
      };

      const mockRecipeWithSteps: Recipe = {
        ...mockCreatedRecipe,
        steps: [mockStep],
      };

      recipeRepository.create.mockResolvedValue(mockCreatedRecipe);
      recipeRepository.findStepsByRecipeId.mockResolvedValue([]);
      atomRepository.create.mockResolvedValue(mockAtom);
      recipeRepository.createStep.mockResolvedValue(mockStep);
      recipeRepository.findByIdWithSteps.mockResolvedValue(mockRecipeWithSteps);

      const result = await useCase.execute(
        {
          title: 'Recipe With Steps',
          published: true,
          moduleId: 'module-1',
          steps: [
            {
              stepType: 'content',
              script: { content: { text: 'Hello world' } },
            },
          ],
        },
        'user-1',
      );

      expect(recipeRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Recipe With Steps',
          published: true,
          moduleId: 'module-1',
          authorId: 'user-1',
        }),
      );
      expect(atomRepository.create).toHaveBeenCalled();
      expect(recipeRepository.createStep).toHaveBeenCalledWith(
        expect.objectContaining({
          recipeId: 'recipe-123',
          atomId: 'atom-123',
          stepType: 'content',
          order: 0,
        }),
      );
      expect(result.steps).toHaveLength(1);
      expect(result.steps[0]).toEqual(mockStep);
    });
  });
});
