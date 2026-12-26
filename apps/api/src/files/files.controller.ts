import { Controller, Get, Put, Post, Delete, Body, Param, Query, UseGuards, Req, Res, UploadedFile, UseInterceptors, BadRequestException } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { FilesService } from './files.service';

@Controller('servers/:id/files')
@UseGuards(JwtAuthGuard)
export class FilesController {
  constructor(private readonly svc: FilesService) {}

  private admin(req: any) { return req.user.role === 'owner' || req.user.role === 'administrator'; }

  @Get()
  list(@Param('id') id: string, @Req() req: any, @Query('path') path?: string) {
    return this.svc.list(id, path || '/', req.user.sub, this.admin(req));
  }

  @Get('content')
  read(@Param('id') id: string, @Req() req: any, @Query('path') path?: string) {
    return this.svc.read(id, path || '', req.user.sub, this.admin(req));
  }

  @Put('content')
  write(@Param('id') id: string, @Req() req: any, @Query('path') path?: string, @Body() body?: { content?: string }) {
    return this.svc.write(id, path || '', body?.content ?? '', req.user.sub, this.admin(req));
  }

  @Post('mkdir')
  mkdir(@Param('id') id: string, @Req() req: any, @Body() body: { path: string }) {
    return this.svc.mkdir(id, body.path, req.user.sub, this.admin(req));
  }

  @Post('rename')
  rename(@Param('id') id: string, @Req() req: any, @Body() body: { from: string; to: string }) {
    return this.svc.rename(id, body.from, body.to, req.user.sub, this.admin(req));
  }

  @Delete()
  remove(@Param('id') id: string, @Req() req: any, @Query('path') path?: string) {
    return this.svc.remove(id, path || '', req.user.sub, this.admin(req));
  }

  @Get('download')
  async download(@Param('id') id: string, @Req() req: any, @Res() res: Response, @Query('path') path?: string) {
    const buf = await this.svc.download(id, path || '', req.user.sub, this.admin(req));
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${(path || '').split('/').pop()}"`);
    res.send(buf);
  }

  @Post('upload')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 100 * 1024 * 1024 } }))
  async upload(@Param('id') id: string, @Req() req: any, @UploadedFile() file: any, @Query('path') path?: string) {
    if (!file?.buffer) throw new BadRequestException('file required');
    const base = (path && path.trim()) ? path.trim() : '/';
    const target = `${base.replace(/\/$/, '')}/${file.originalname}`;
    return this.svc.upload(id, target, file.buffer, req.user.sub, this.admin(req));
  }

  @Post('upload/chunk')
  @UseInterceptors(FileInterceptor('chunk', { limits: { fileSize: 8 * 1024 * 1024 } }))
  async uploadChunk(@Param('id') id: string, @Req() req: any, @UploadedFile() file: any, @Query('path') path?: string, @Query('uploadId') uploadId?: string, @Query('index') index?: string) {
    if (!file?.buffer) throw new BadRequestException('chunk required');
    const target = (path && path.trim()) ? path.trim() : '/';
    const idx = Number(index);
    return this.svc.uploadChunk(id, target, file.buffer, String(uploadId || ''), idx, req.user.sub, this.admin(req));
  }

  @Post('upload/complete')
  async uploadComplete(@Param('id') id: string, @Req() req: any, @Query('path') path?: string, @Query('uploadId') uploadId?: string, @Query('overwrite') overwrite?: string) {
    const target = (path && path.trim()) ? path.trim() : '/';
    return this.svc.completeUpload(id, target, String(uploadId || ''), req.user.sub, this.admin(req), overwrite === 'true');
  }

  @Delete('upload')
  async uploadCancel(@Param('id') id: string, @Req() req: any, @Query('uploadId') uploadId?: string) {
    return this.svc.cancelUpload(id, String(uploadId || ''), req.user.sub, this.admin(req));
  }
}
