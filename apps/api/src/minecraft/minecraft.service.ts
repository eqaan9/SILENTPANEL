import { Injectable } from '@nestjs/common';

@Injectable()
export class MinecraftService {
  software() {
    return [
      { id: 'paper', name: 'Paper', description: 'High-performance Spigot fork' },
      { id: 'spigot', name: 'Spigot', description: 'Modified Bukkit server' },
      { id: 'purpur', name: 'Purpur', description: 'Paper fork with extra features' },
      { id: 'fabric', name: 'Fabric', description: 'Lightweight modding platform' },
      { id: 'forge', name: 'Forge', description: 'Modding platform' },
      { id: 'vanilla', name: 'Vanilla', description: 'Official Minecraft server' },
      { id: 'velocity', name: 'Velocity', description: 'Modern proxy' },
      { id: 'waterfall', name: 'Waterfall', description: 'BungeeCord fork' },
    ];
  }

  javaVersions() {
    return [
      { id: '8', name: 'Java 8', lts: false },
      { id: '11', name: 'Java 11', lts: true },
      { id: '17', name: 'Java 17', lts: true },
      { id: '21', name: 'Java 21', lts: true },
    ];
  }

  versions(software?: string) {
    const base = ['1.21.1', '1.20.4', '1.19.4', '1.18.2', '1.16.5'];
    if (software === 'fabric' || software === 'forge') return ['1.21.1', '1.20.4', '1.19.4', '1.18.2'];
    return base;
  }
}