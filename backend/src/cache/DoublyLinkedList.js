/**
 * Node stored inside a doubly linked list.
 */
export class ListNode {
  /**
   * @param {string} key
   * @param {*} value
   * @param {number} [freq=1]
   */
  constructor(key, value, freq = 1) {
    this.key = key;
    this.value = value;
    this.freq = freq;
    this.prev = null;
    this.next = null;
  }
}

/**
 * Hand-written doubly linked list with head and tail sentinel nodes.
 * Provides O(1) append, remove, pop-front, and move-to-back operations.
 */
export class DoublyLinkedList {
  constructor() {
    this.head = new ListNode(null, null, 0);
    this.tail = new ListNode(null, null, 0);
    this.head.next = this.tail;
    this.tail.prev = this.head;
    this.length = 0;
  }

  /**
   * @returns {boolean}
   */
  isEmpty() {
    return this.length === 0;
  }

  /**
   * Inserts a node right before the tail sentinel (O(1)).
   * @param {ListNode} node
   */
  appendLast(node) {
    const prevLast = this.tail.prev;
    prevLast.next = node;
    node.prev = prevLast;
    node.next = this.tail;
    this.tail.prev = node;
    this.length += 1;
  }

  /**
   * Unlinks an arbitrary node from the list (O(1)).
   * @param {ListNode} node
   * @returns {ListNode}
   */
  remove(node) {
    const prevNode = node.prev;
    const nextNode = node.next;
    prevNode.next = nextNode;
    nextNode.prev = prevNode;
    node.prev = null;
    node.next = null;
    this.length -= 1;
    return node;
  }

  /**
   * Removes and returns the node right after the head sentinel (O(1)).
   * @returns {ListNode|null}
   */
  removeFirst() {
    if (this.isEmpty()) {
      return null;
    }
    return this.remove(this.head.next);
  }

  /**
   * Moves an existing node in this list to the tail end (O(1)).
   * @param {ListNode} node
   */
  moveToLast(node) {
    this.remove(node);
    this.appendLast(node);
  }

  /**
   * Returns a snapshot array from head to tail for inspection/debugging.
   * @returns {ListNode[]}
   */
  toArray() {
    const items = [];
    let curr = this.head.next;
    while (curr !== this.tail) {
      items.push(curr);
      curr = curr.next;
    }
    return items;
  }
}
