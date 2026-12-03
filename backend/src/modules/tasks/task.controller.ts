import type { Request, Response } from 'express';
import { requireCurrentUser } from '../../shared/http/async-handler.js';
import { parseWithSchema } from '../../shared/http/validate.middleware.js';
import type { TaskWorkflowFacade } from './task-workflow.facade.js';
import {
  createTaskBodySchema,
  myTasksQuerySchema,
  projectParamsForTasksSchema,
  taskFiltersQuerySchema,
  taskIdParamsSchema,
  updateTaskBodySchema,
} from './task.validator.js';

export class TaskController {
  public constructor(private readonly taskFacade: TaskWorkflowFacade) {}

  public listForProject = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const { id } = parseWithSchema(projectParamsForTasksSchema, req.params);
    const filters = parseWithSchema(taskFiltersQuerySchema, req.query);
    const tasks = await this.taskFacade.listProjectTasks(id, user.id, filters);
    res.status(200).json({ tasks });
  };

  public createForProject = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const { id } = parseWithSchema(projectParamsForTasksSchema, req.params);
    const body = parseWithSchema(createTaskBodySchema, req.body);
    const task = await this.taskFacade.createTask(id, user.id, body);
    res.status(201).json(task);
  };

  public update = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const { id } = parseWithSchema(taskIdParamsSchema, req.params);
    const body = parseWithSchema(updateTaskBodySchema, req.body);
    const task = await this.taskFacade.updateTask(id, user.id, body);
    res.status(200).json(task);
  };

  public delete = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const { id } = parseWithSchema(taskIdParamsSchema, req.params);
    await this.taskFacade.deleteTask(id, user.id);
    res.sendStatus(204);
  };

  public listMine = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const { organizationId } = parseWithSchema(myTasksQuerySchema, req.query);
    const tasks = await this.taskFacade.listMyTasks(user.id, organizationId);
    res.status(200).json({ tasks });
  };
}

