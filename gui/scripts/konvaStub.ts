class MockNode {
  attrs: Record<string, unknown>;
  children: MockNode[] = [];
  constructor(attrs: Record<string, unknown> = {}) {
    this.attrs = { ...attrs };
  }
  add(...nodes: MockNode[]) {
    this.children.push(...nodes);
    return this;
  }
  destroyChildren() {
    this.children = [];
    return this;
  }
  find(selector: string): MockNode[] {
    const name = selector.startsWith(".") ? selector.slice(1) : selector;
    const out: MockNode[] = [];
    for (const c of this.children) {
      if (c.attrs.name === name) out.push(c);
      out.push(...c.find(selector));
    }
    return out;
  }
  destroy() {}
  findOne(selector: string): MockNode | null {
    const name = selector.startsWith(".") ? selector.slice(1) : selector;
    for (const c of this.children) {
      if (c.attrs.name === name) return c;
      const found = c.findOne(selector);
      if (found) return found;
    }
    return null;
  }
  position(p?: { x: number; y: number }) {
    if (p) {
      this.attrs.x = p.x;
      this.attrs.y = p.y;
    }
    return {
      x: (this.attrs.x as number) || 0,
      y: (this.attrs.y as number) || 0,
    };
  }
  rotation(r?: number) {
    if (r !== undefined) this.attrs.rotation = r;
    return (this.attrs.rotation as number) || 0;
  }
  visible(v?: boolean) {
    if (v !== undefined) this.attrs.visible = v;
    return this.attrs.visible !== false;
  }
  scaleY(s?: number) {
    if (s !== undefined) this.attrs.scaleY = s;
    return (this.attrs.scaleY as number) || 1;
  }
  getAttr(k: string) {
    return this.attrs[k];
  }
  setAttr(k: string, v: unknown) {
    this.attrs[k] = v;
  }
  fill(v?: string) {
    if (v !== undefined) this.attrs.fill = v;
    return this.attrs.fill;
  }
  stroke(v?: string) {
    if (v !== undefined) this.attrs.stroke = v;
    return this.attrs.stroke;
  }
  opacity(v?: number) {
    if (v !== undefined) this.attrs.opacity = v;
    return this.attrs.opacity;
  }
  text(v?: string) {
    if (v !== undefined) this.attrs.text = v;
    return this.attrs.text;
  }
  shadowBlur(v?: number) {
    if (v !== undefined) this.attrs.shadowBlur = v;
    return this.attrs.shadowBlur;
  }
  shadowColor(v?: string) {
    if (v !== undefined) this.attrs.shadowColor = v;
    return this.attrs.shadowColor;
  }
  shadowOpacity(v?: number) {
    if (v !== undefined) this.attrs.shadowOpacity = v;
    return this.attrs.shadowOpacity;
  }
  batchDraw() {}
}

const Konva = {
  Group: MockNode,
  Layer: MockNode,
  Stage: MockNode,
  Rect: MockNode,
  Circle: MockNode,
  Line: MockNode,
  Text: MockNode,
  Image: MockNode,
  Arc: MockNode,
  Wedge: MockNode,
};

export default Konva;
