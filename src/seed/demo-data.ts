import { buildContainerQrPayload } from '@/qr/protocol';
import type { ItemRecord, LocationNode } from '@/types/models';

export interface SeedDataset {
  locations: LocationNode[];
  items: ItemRecord[];
}

function plusDaysIso(daysFromNow: number): string {
  const d = new Date(Date.now() + daysFromNow * 86_400_000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function createDemoSeedDataset(deviceId: string, now = Date.now()): SeedDataset {
  const mkLoc = (
    id: string,
    parentId: string | null,
    name: string,
    nodeType: LocationNode['nodeType'],
    code: string,
    sortOrder: number
  ): LocationNode => ({
    id,
    parentId,
    name,
    nodeType,
    code,
    qrPayload: buildContainerQrPayload(id),
    coverPhotoHash: null,
    sortOrder,
    updatedAt: now,
    updatedBy: deviceId,
    deletedAt: null,
  });

  const mkItem = (
    id: string,
    locationId: string,
    name: string,
    aliases: string[],
    category: ItemRecord['category'],
    quantity: number,
    unit: string,
    expiryDate: string | null = null,
    status: ItemRecord['status'] = 'stored',
    note = ''
  ): ItemRecord => ({
    id,
    locationId,
    name,
    aliases,
    category,
    quantity,
    unit,
    expiryDate,
    status,
    note,
    photoHash: null,
    updatedAt: now,
    updatedBy: deviceId,
    deletedAt: null,
  });

  const locations: LocationNode[] = [
    mkLoc('loc-home-1', null, '我的家', 'home', 'H01', 1),

    mkLoc('loc-room-living', 'loc-home-1', '客厅', 'room', 'R01', 1),
    mkLoc('loc-room-master', 'loc-home-1', '主卧', 'room', 'R02', 2),
    mkLoc('loc-room-kitchen', 'loc-home-1', '厨房', 'room', 'R03', 3),
    mkLoc('loc-room-storage', 'loc-home-1', '储藏间', 'room', 'R04', 4),

    mkLoc('loc-furn-tv', 'loc-room-living', '电视柜', 'furniture', 'F01', 1),
    mkLoc('loc-box-digital', 'loc-furn-tv', '左二数码线材盒', 'container', 'A01', 1),
    mkLoc('loc-box-med', 'loc-furn-tv', '家庭应急医药箱', 'container', 'A02', 2),

    mkLoc('loc-furn-wardrobe', 'loc-room-master', '顶天立地衣柜', 'furniture', 'F02', 1),
    mkLoc('loc-box-winter', 'loc-furn-wardrobe', '顶层真空压缩袋1号', 'container', 'B01', 1),
    mkLoc('loc-box-docs', 'loc-furn-wardrobe', '带锁证件票据盒', 'container', 'B02', 2),

    mkLoc('loc-furn-sink', 'loc-room-kitchen', '水槽下橱柜', 'furniture', 'F03', 1),
    mkLoc('loc-box-clean', 'loc-furn-sink', '清洁囤货篮', 'container', 'C01', 1),

    mkLoc('loc-furn-rack', 'loc-room-storage', '四层角钢货架', 'furniture', 'F04', 1),
    mkLoc('loc-box-tools', 'loc-furn-rack', '五金工具箱', 'container', 'D01', 1),
    mkLoc('loc-box-camp', 'loc-furn-rack', '户外露营装备箱', 'container', 'D02', 2),
  ];

  const items: ItemRecord[] = [
    mkItem(
      'item-1',
      'loc-box-digital',
      '65W 氮化镓快充头',
      ['PD充电头', '苹果快充', 'Mac充电器'],
      '数码配件',
      2,
      '个',
      null,
      'stored',
      '双 C 口 + 单 A 口'
    ),
    mkItem(
      'item-2',
      'loc-box-digital',
      'Type-C 编织快充线',
      ['数据线', '安卓线', '充电线'],
      '数码配件',
      4,
      '根',
      null,
      'stored',
      '1.5米白色'
    ),
    mkItem(
      'item-3',
      'loc-box-digital',
      '5号碱性电池',
      ['AA电池', '南孚电池'],
      '日用百货',
      12,
      '节',
      plusDaysIso(320),
      'stored',
      '遥控器/门锁备用'
    ),
    mkItem(
      'item-4',
      'loc-box-med',
      '布洛芬缓释胶囊',
      ['退烧药', '止痛药', '芬必得'],
      '医药健康',
      1,
      '盒',
      plusDaysIso(18),
      'stored',
      '临期记得补货'
    ),
    mkItem(
      'item-5',
      'loc-box-med',
      '防水创可贴',
      ['止血贴', '伤口贴'],
      '医药健康',
      2,
      '盒',
      plusDaysIso(420),
      'stored',
      ''
    ),
    mkItem(
      'item-6',
      'loc-box-med',
      '红外线耳温枪',
      ['体温计', '额温枪'],
      '医药健康',
      1,
      '支',
      null,
      'taken_out',
      '昨天拿到宝宝房间桌上了'
    ),
    mkItem(
      'item-7',
      'loc-box-winter',
      '长款鹅绒羽绒服',
      ['冬衣', '厚外套'],
      '衣物织品',
      2,
      '件',
      null,
      'stored',
      '已干洗封袋'
    ),
    mkItem(
      'item-8',
      'loc-box-docs',
      '护照与港澳通行证',
      ['出境证件', '旅行证件'],
      '证件票据',
      3,
      '本',
      null,
      'stored',
      '全家三人一起放在透明拉链袋'
    ),
    mkItem(
      'item-9',
      'loc-box-clean',
      '抽取式加厚垃圾袋',
      ['厨房垃圾袋', '清洁袋'],
      '厨卫清洁',
      5,
      '卷',
      null,
      'stored',
      '45×50cm'
    ),
    mkItem(
      'item-10',
      'loc-box-clean',
      '洗碗机凝珠',
      ['洗碗块', '洗碗粉'],
      '厨卫清洁',
      2,
      '袋',
      plusDaysIso(25),
      'stored',
      '柠檬味'
    ),
    mkItem(
      'item-11',
      'loc-box-tools',
      '电动螺丝刀套装',
      ['电钻', '精密批头', '修电脑工具'],
      '五金工具',
      1,
      '套',
      null,
      'stored',
      '内含 24 枚 S2 批头'
    ),
    mkItem(
      'item-12',
      'loc-box-tools',
      '强力免钉胶',
      ['建筑胶', '粘钩胶'],
      '五金工具',
      2,
      '支',
      plusDaysIso(-5),
      'stored',
      '检查是否已固化'
    ),
    mkItem(
      'item-13',
      'loc-box-camp',
      '便携卡式炉与气罐',
      ['野餐炉', '露营灶'],
      '户外出行',
      1,
      '套',
      null,
      'stored',
      '气罐单独套保护盖'
    ),
  ];

  return { locations, items };
}
