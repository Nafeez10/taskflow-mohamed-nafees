import type { Request, Response } from 'express';
import { requireCurrentUser } from '../../shared/http/async-handler.js';
import { parseWithSchema } from '../../shared/http/validate.middleware.js';
import { z } from 'zod';
import type { ProjectBoardFacade } from './project-board.facade.js';
import {
  createColumnBodySchema,
  createProjectBodySchema,
  projectColumnParamsSchema,
  projectIdParamsSchema,
  projectMemberParamsSchema,
  updateProjectBodySchema,
  updateProjectMemberPermissionsBodySchema,
} from './project.validator.js';

const orgIdParamSchema = z.object({
  orgId: z.string().uuid('Invalid organization ID'),
});

export class ProjectController {
  public constructor(private readonly projectFacade: ProjectBoardFacade) {}

  public listByOrganization = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const { orgId } = parseWithSchema(orgIdParamSchema, req.params);
    const projects = await this.projectFacade.listProjectsInOrganization(orgId, user.id);
    res.status(200).json({ projects });
  };

  public createInOrganization = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const { orgId } = parseWithSchema(orgIdParamSchema, req.params);
    const body = parseWithSchema(createProjectBodySchema, req.body);
    const project = await this.projectFacade.createProjectInOrganization(orgId, user.id, body);
    res.status(201).json(project);
  };

  public getById = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const { id } = parseWithSchema(projectIdParamsSchema, req.params);
    const project = await this.projectFacade.getProjectDetail(id, user.id);
    res.status(200).json(project);
  };

  public update = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const { id } = parseWithSchema(projectIdParamsSchema, req.params);
    const body = parseWithSchema(updateProjectBodySchema, req.body);
    const project = await this.projectFacade.updateProject(id, user.id, body);
    res.status(200).json(project);
  };

  public delete = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const { id } = parseWithSchema(projectIdParamsSchema, req.params);
    await this.projectFacade.deleteProject(id, user.id);
    res.sendStatus(204);
  };

  public addColumn = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const { id } = parseWithSchema(projectIdParamsSchema, req.params);
    const body = parseWithSchema(createColumnBodySchema, req.body);
    const column = await this.projectFacade.addColumn(id, user.id, body);
    res.status(201).json(column);
  };

  public deleteColumn = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const { id, columnId } = parseWithSchema(projectColumnParamsSchema, req.params);
    await this.projectFacade.deleteColumn(id, columnId, user.id);
    res.sendStatus(204);
  };

  public listMembers = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const { id } = parseWithSchema(projectIdParamsSchema, req.params);
    const members = await this.projectFacade.listMembers(id, user.id);
    res.status(200).json(members);
  };

  public updateMemberPermissions = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const { id, userId } = parseWithSchema(projectMemberParamsSchema, req.params);
    const body = parseWithSchema(updateProjectMemberPermissionsBodySchema, req.body);
    const updated = await this.projectFacade.updateContributorPermissions(
      id,
      user.id,
      userId,
      body,
    );
    res.status(200).json(updated);
  };

  public removeContributor = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const { id, userId } = parseWithSchema(projectMemberParamsSchema, req.params);
    await this.projectFacade.removeContributor(id, user.id, userId);
    res.sendStatus(204);
  };
}

