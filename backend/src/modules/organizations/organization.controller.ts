import type { Request, Response } from 'express';
import { requireCurrentUser } from '../../shared/http/async-handler.js';
import { parseWithSchema } from '../../shared/http/validate.middleware.js';
import type { OrganizationFacade } from './organization.facade.js';
import {
  createOrganizationBodySchema,
  orgIdParamsSchema,
  orgMemberParamsSchema,
  searchOrgMembersQuerySchema,
  updateOrganizationBodySchema,
  updateOrgMemberPermissionsBodySchema,
} from './organization.validator.js';

export class OrganizationController {
  public constructor(private readonly orgFacade: OrganizationFacade) {}

  public list = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const organizations = await this.orgFacade.listOrganizations(user.id);
    res.status(200).json({ organizations });
  };

  public create = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const body = parseWithSchema(createOrganizationBodySchema, req.body);
    const organization = await this.orgFacade.createOrganization(user.id, body);
    res.status(201).json(organization);
  };

  public getById = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const { orgId } = parseWithSchema(orgIdParamsSchema, req.params);
    const organization = await this.orgFacade.getOrganization(orgId, user.id);
    res.status(200).json(organization);
  };

  public update = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const { orgId } = parseWithSchema(orgIdParamsSchema, req.params);
    const body = parseWithSchema(updateOrganizationBodySchema, req.body);
    const organization = await this.orgFacade.updateOrganization(orgId, user.id, body);
    res.status(200).json(organization);
  };

  public delete = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const { orgId } = parseWithSchema(orgIdParamsSchema, req.params);
    await this.orgFacade.deleteOrganization(orgId, user.id);
    res.sendStatus(204);
  };

  public listMembers = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const { orgId } = parseWithSchema(orgIdParamsSchema, req.params);
    const members = await this.orgFacade.listMembers(orgId, user.id);
    res.status(200).json(members);
  };

  public searchMembers = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const { orgId } = parseWithSchema(orgIdParamsSchema, req.params);
    const { q } = parseWithSchema(searchOrgMembersQuerySchema, req.query);
    const users = await this.orgFacade.searchMembers(orgId, user.id, q);
    res.status(200).json(users);
  };

  public updateMemberPermissions = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const { orgId, userId } = parseWithSchema(orgMemberParamsSchema, req.params);
    const body = parseWithSchema(updateOrgMemberPermissionsBodySchema, req.body);
    const updated = await this.orgFacade.updateMemberPermissions(orgId, user.id, userId, body);
    res.status(200).json(updated);
  };

  public removeMember = async (req: Request, res: Response): Promise<void> => {
    const user = requireCurrentUser(req);
    const { orgId, userId } = parseWithSchema(orgMemberParamsSchema, req.params);
    await this.orgFacade.removeMember(orgId, user.id, userId);
    res.sendStatus(204);
  };
}

