import type { Ingredient, MapEdge, MapNode, NodeType, PlayerState, Recipe, RouteColorKey } from './types';

export const MAX_HOLD = 5;

export const BOARD_WORLD = {
  width: 900,
  height: 540,
} as const;

export const MAP_NODES: readonly MapNode[] = [
  { id: 'tuan_chau', name: 'Bến Tuần Châu', type: 'start', x: 95, y: 270, icon: '⚓', desc: 'Điểm xuất phát' },
  { id: 'trong_mai', name: 'Hòn Trống Mái', type: 'shallow', x: 245, y: 145, icon: '🐟', desc: 'Vùng Nông (1 Xu)' },
  { id: 'ti_top', name: 'Đảo Ti Tốp', type: 'shallow', x: 245, y: 395, icon: '🦐', desc: 'Vùng Nông (1 Xu)' },
  { id: 'cua_van', name: 'Làng Chài Cửa Vạn', type: 'market', x: 405, y: 270, icon: '🏮', desc: 'Chợ Nổi (Trao đổi)' },
  { id: 'dinh_huong', name: 'Hòn Đỉnh Hương', type: 'limestone', x: 415, y: 95, icon: '🦑', desc: 'Khe Đá Vôi (2 Xu)' },
  { id: 'hang_luon', name: 'Hang Luồn', type: 'limestone', x: 430, y: 445, icon: '🦪', desc: 'Khe Đá Vôi (2 Xu)' },
  { id: 'vung_vieng', name: 'Làng Chài Vung Viêng', type: 'market', x: 585, y: 145, icon: '🏮', desc: 'Chợ Nổi (Trao đổi)' },
  { id: 'tram_xanh', name: 'Trạm Xanh Hạ Long', type: 'green', x: 595, y: 375, icon: '♻️', desc: 'Đổi Rác +1Đ & Gia vị' },
  { id: 'sung_sot', name: 'Hang Sửng Sốt', type: 'deep', x: 765, y: 115, icon: '🪱', desc: 'Biển Sâu (3 Xu)' },
  { id: 'dau_go', name: 'Hang Đầu Gỗ', type: 'deep', x: 775, y: 430, icon: '🦞', desc: 'Biển Sâu (3 Xu)' },
  { id: 'cho_dem', name: 'Chợ Đêm Hạ Long', type: 'market', x: 805, y: 270, icon: '🏮', desc: 'Chợ Nổi (Trao đổi)' },
];

export const ROUTE_COLORS: Record<RouteColorKey, string> = {
  emerald: '#0D9488',
  sand: '#D97706',
  sunset: '#EA580C',
};

export const MAP_EDGES: readonly MapEdge[] = [
  { from: 'tuan_chau', to: 'trong_mai', color: 'emerald' },
  { from: 'tuan_chau', to: 'ti_top', color: 'sand' },
  { from: 'tuan_chau', to: 'cua_van', color: 'sunset' },
  { from: 'trong_mai', to: 'dinh_huong', color: 'emerald' },
  { from: 'trong_mai', to: 'cua_van', color: 'sand' },
  { from: 'ti_top', to: 'hang_luon', color: 'emerald' },
  { from: 'ti_top', to: 'cua_van', color: 'sunset' },
  { from: 'cua_van', to: 'dinh_huong', color: 'sand' },
  { from: 'cua_van', to: 'hang_luon', color: 'emerald' },
  { from: 'cua_van', to: 'vung_vieng', color: 'sunset' },
  { from: 'cua_van', to: 'tram_xanh', color: 'emerald' },
  { from: 'dinh_huong', to: 'vung_vieng', color: 'sand' },
  { from: 'hang_luon', to: 'tram_xanh', color: 'sunset' },
  { from: 'vung_vieng', to: 'sung_sot', color: 'sunset' },
  { from: 'vung_vieng', to: 'cho_dem', color: 'sand' },
  { from: 'vung_vieng', to: 'tram_xanh', color: 'emerald' },
  { from: 'tram_xanh', to: 'dau_go', color: 'sunset' },
  { from: 'tram_xanh', to: 'cho_dem', color: 'sand' },
  { from: 'sung_sot', to: 'cho_dem', color: 'emerald' },
  { from: 'dau_go', to: 'cho_dem', color: 'sand' },
];

export const NODE_STYLES: Record<NodeType, { fill: string; stroke: string; text: string }> = {
  start: { fill: '#475569', stroke: '#CBD5E1', text: '#334155' },
  shallow: { fill: '#0284C7', stroke: '#BAE6FD', text: '#0369A1' },
  limestone: { fill: '#0D9488', stroke: '#99F6E4', text: '#0F766E' },
  deep: { fill: '#4338CA', stroke: '#C7D2FE', text: '#3730A3' },
  market: { fill: '#D97706', stroke: '#FDE68A', text: '#B45309' },
  green: { fill: '#16A34A', stroke: '#BBF7D0', text: '#15803D' },
};

export interface BoatTheme {
  readonly key: string;
  readonly hull: string;
  readonly sailMain: string;
  readonly sailSub: string;
  readonly rib: string;
  readonly hex: string;
}

export const BOAT_THEMES: readonly BoatTheme[] = [
  { key: 'red', hull: '#7C2D12', sailMain: '#E11D48', sailSub: '#FB7185', rib: '#9F1239', hex: '#E11D48' },
  { key: 'gold', hull: '#1E3A8A', sailMain: '#F59E0B', sailSub: '#FCD34D', rib: '#B45309', hex: '#D97706' },
  { key: 'teal', hull: '#134E4A', sailMain: '#0D9488', sailSub: '#5EEAD4', rib: '#115E59', hex: '#0D9488' },
  { key: 'brown', hull: '#431407', sailMain: '#9A3412', sailSub: '#FB923C', rib: '#7C2D12', hex: '#9A3412' },
];

export const INGREDIENTS: Record<string, Ingredient> = {
  ca_bong: { id: 'ca_bong', name: 'Cá Bống Đục', emoji: '🐟', value: 1, category: 'seafood', tier: 'shallow', badgeClass: 'tier-shallow' },
  tom_sat: { id: 'tom_sat', name: 'Tôm Sắt', emoji: '🦐', value: 1, category: 'seafood', tier: 'shallow', badgeClass: 'tier-shallow' },
  muc_mai: { id: 'muc_mai', name: 'Mực Mai', emoji: '🦑', value: 2, category: 'seafood', tier: 'limestone', badgeClass: 'tier-limestone' },
  ngan: { id: 'ngan', name: 'Ngán Biển', emoji: '🦪', value: 2, category: 'seafood', tier: 'limestone', badgeClass: 'tier-limestone' },
  sam: { id: 'sam', name: 'Sam Biển', emoji: '🦀', value: 2, category: 'seafood', tier: 'limestone', badgeClass: 'tier-limestone' },
  sa_sung: { id: 'sa_sung', name: 'Sá Sùng', emoji: '🪱', value: 3, category: 'seafood', tier: 'deep', badgeClass: 'tier-deep' },
  cua_bien: { id: 'cua_bien', name: 'Cua Biển', emoji: '🦞', value: 3, category: 'seafood', tier: 'deep', badgeClass: 'tier-deep' },
  rac_bien: { id: 'rac_bien', name: 'Rác Biển', emoji: '🗑️', value: 0, category: 'trash', tier: 'trash', badgeClass: 'tier-trash' },
  gao_nep: { id: 'gao_nep', name: 'Gạo Nếp', emoji: '🍚', value: 1, category: 'spice', tier: 'land', badgeClass: 'tier-spice' },
  hanh_thi_la: { id: 'hanh_thi_la', name: 'Hành Thì Là', emoji: '🌿', value: 1, category: 'spice', tier: 'land', badgeClass: 'tier-spice' },
  bun_tuoi: { id: 'bun_tuoi', name: 'Bún Tươi', emoji: '🍜', value: 1, category: 'spice', tier: 'land', badgeClass: 'tier-spice' },
  mam_cat_hai: { id: 'mam_cat_hai', name: 'Mắm Cát Hải', emoji: '🍶', value: 1, category: 'spice', tier: 'land', badgeClass: 'tier-spice' },
};

export const SPICE_IDS: readonly string[] = ['gao_nep', 'hanh_thi_la', 'bun_tuoi', 'mam_cat_hai'];

export const FISHING_POOLS: Record<'shallow' | 'limestone' | 'deep', { trashRate: number; items: readonly string[] }> = {
  shallow: { trashRate: 0.1, items: ['ca_bong', 'tom_sat'] },
  limestone: { trashRate: 0.15, items: ['muc_mai', 'ngan', 'sam'] },
  deep: { trashRate: 0.25, items: ['sa_sung', 'cua_bien'] },
};

export const RECIPES_MASTER: readonly Recipe[] = [
  { id: 'ca_bong_kho', name: 'Cá Bống Đục Kho Tiêu', points: 3, emoji: '🍲', ingredients: ['ca_bong', 'mam_cat_hai'], fact: 'Cá bống đục sống gần bờ cát vùng vịnh Hạ Long có thịt trắng, chắc và thơm ngọt, kho cùng nước mắm cốt Cát Hải là món cơm dân dã nức tiếng của ngư dân.' },
  { id: 'xoi_tom_sat', name: 'Xôi Tôm Sắt', points: 3, emoji: '🍙', ingredients: ['tom_sat', 'gao_nep'], fact: 'Tôm sắt tuy nhỏ nhưng thịt rất ngọt và chắc; khi kết hợp với gạo nếp nương dẻo thơm tạo nên bữa sáng trứ danh của người dân vùng biển Quảng Ninh.' },
  { id: 'cha_muc', name: 'Chả Mực Giã Tay', points: 4, emoji: '🍘', ingredients: ['muc_mai', 'hanh_thi_la'], fact: 'Chả mực Hạ Long lọt Top món ăn ngon châu Á nhờ bí quyết chọn mực mai tươi rói đánh bắt ngay trên vịnh và giã hoàn toàn bằng tay để giữ độ giòn sần sật.' },
  { id: 'chao_ngan', name: 'Cháo Ngán Hạ Long', points: 5, emoji: '🥣', ingredients: ['ngan', 'gao_nep', 'hanh_thi_la'], fact: 'Con ngán là đặc sản quý chỉ sinh trưởng ở vùng bãi triều Quảng Ninh; cháo ngán nóng hổi rắc hành thì là có vị ngọt thanh và hương thơm không thể nhầm lẫn.' },
  { id: 'bun_tom', name: 'Bún Tôm Hạ Long', points: 4, emoji: '🍜', ingredients: ['tom_sat', 'bun_tuoi', 'hanh_thi_la'], fact: 'Một bát bún tôm đúng điệu đất mỏ phải có nước dùng ninh từ vỏ tôm sắt tươi, ăn kèm rau cần hoặc thì là tạo vị ngọt thanh mát giữa nắng gió vịnh biển.' },
  { id: 'sam_xao', name: 'Sam Xào Chua Ngọt', points: 5, emoji: '🥘', ingredients: ['sam', 'mam_cat_hai', 'hanh_thi_la'], fact: 'Sam biển luôn đi thành đôi nên người Quảng Ninh có câu "dính như sam". Thịt sam chế biến chua ngọt đậm đà là nét văn hóa ẩm thực độc đáo của phố biển.' },
  { id: 'bun_muc', name: 'Bún Mực Hải Sản', points: 5, emoji: '🍥', ingredients: ['muc_mai', 'bun_tuoi', 'mam_cat_hai'], fact: 'Mực mai tươi cắt miếng dày, chần vừa chín tới giữ nguyên độ giòn ngọt, hòa quyện cùng nước dùng đậm vị mắm biển truyền thống.' },
  { id: 'pho_sa_sung', name: 'Phở Sá Sùng', points: 7, emoji: '🍲', ingredients: ['sa_sung', 'bun_tuoi', 'hanh_thi_la'], fact: 'Sá sùng Quan Lạn – Vân Đồn xưa từng là sản vật tiến vua và được ví như "vàng ròng" của biển, chỉ cần vài con khô thả vào nồi là nước dùng ngọt tự nhiên.' },
  { id: 'cua_rang_me', name: 'Cua Biển Rang Me', points: 7, emoji: '🦀', ingredients: ['cua_bien', 'mam_cat_hai', 'hanh_thi_la'], fact: 'Cua biển vùng vịnh Hạ Long – Cát Bà nổi tiếng chắc thịt, đầy gạch nhờ nguồn thức ăn tự nhiên phong phú quanh các đảo đá vôi.' },
  { id: 'mam_co_halong', name: 'Mâm Cỗ Hạ Long', points: 9, emoji: '🍱', ingredients: ['sa_sung', 'muc_mai', 'gao_nep', 'mam_cat_hai'], fact: 'Tinh hoa ẩm thực đất mỏ hội tụ đầy đủ sản vật quý của biển cả và đồng bằng, thể hiện lòng hiếu khách nồng hậu của người dân Quảng Ninh.' },
];

export function getNodeById(id: string): MapNode {
  const found = MAP_NODES.find((n) => n.id === id);
  return found ?? MAP_NODES[0];
}

export function getNeighbors(nodeId: string): string[] {
  const result: string[] = [];
  for (const edge of MAP_EDGES) {
    if (edge.from === nodeId) result.push(edge.to);
    if (edge.to === nodeId) result.push(edge.from);
  }
  return result;
}

export function getReachableNodes(startId: string, maxSteps: number): string[] {
  const visited = new Map<string, number>([[startId, 0]]);
  const queue: string[] = [startId];
  const reachable: string[] = [];

  while (queue.length > 0) {
    const curr = queue.shift()!;
    const dist = visited.get(curr) ?? 0;
    if (dist >= maxSteps) continue;
    for (const next of getNeighbors(curr)) {
      if (!visited.has(next)) {
        visited.set(next, dist + 1);
        reachable.push(next);
        queue.push(next);
      }
    }
  }
  return reachable;
}

export function getShortestPath(startId: string, targetId: string): string[] {
  if (startId === targetId) return [startId];
  const parent = new Map<string, string | null>([[startId, null]]);
  const queue: string[] = [startId];

  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const next of getNeighbors(curr)) {
      if (!parent.has(next)) {
        parent.set(next, curr);
        if (next === targetId) {
          const path: string[] = [];
          let p: string | null = targetId;
          while (p !== null) {
            path.unshift(p);
            p = parent.get(p) ?? null;
          }
          return path;
        }
        queue.push(next);
      }
    }
  }
  return [];
}

export function canCookRecipe(player: Pick<PlayerState, 'hold'>, recipe: Recipe): boolean {
  const tempHold = [...player.hold];
  for (const reqId of recipe.ingredients) {
    const idx = tempHold.indexOf(reqId);
    if (idx === -1) return false;
    tempHold.splice(idx, 1);
  }
  return true;
}

