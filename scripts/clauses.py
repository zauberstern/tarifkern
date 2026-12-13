"""Clause text preparation: sub-section chunks and German compound parts.

Chunks are contiguous, unmodified pieces of the section text, so a quote taken
from a chunk is a quote from the wording.
"""

import re
from collections import Counter
from dataclasses import dataclass

CHUNK_LIMIT = 1_200  # characters; a longer sub-section is split along its own sub-sections
MIN_CHUNK = 40  # shorter pieces are bare headings or list items; they join the preceding chunk

WORD = re.compile(r"[A-Za-zÄÖÜäöüß]+")
LINKING_S_AFTER = ("ung", "heit", "keit", "schaft", "ion", "tät", "tum", "ling")


@dataclass(frozen=True)
class Chunk:
    ref: str  # as printed in the wording, e.g. "A 17.4" or "A1-6.1"
    text: str


@dataclass
class _Node:
    number: tuple[int, ...]
    printed: str
    start: int
    end: int = 0


def _is_successor(candidate: tuple[int, ...], last: tuple[int, ...]) -> bool:
    """A real heading continues the numbering: first child, next sibling, or the next
    sibling of an ancestor. Anything else ("nach A 4.3", "A 3.1 bis A 3.7") is a
    cross-reference inside running text."""
    if candidate == (*last, 1):
        return True
    return any(candidate == (*last[: depth - 1], last[depth - 1] + 1) for depth in range(1, len(last) + 1))


def _marker(section_ref: str) -> re.Pattern[str]:
    letter, rest = section_ref[0], re.escape(section_ref[1:])
    return re.compile(rf"(?<![\w.-]){letter}\.? ?{rest}((?:\.\d{{1,2}})+)(?=\s)")


def chunk_section(section_ref: str, text: str) -> list[Chunk]:
    """Split one top-level section ("A17", "A1-6") into sub-section chunks."""
    nodes: list[_Node] = []
    last: tuple[int, ...] = ()
    for match in _marker(section_ref).finditer(text):
        number = tuple(int(part) for part in match[1].split(".")[1:])
        if (not last and number == (1,)) or (last and _is_successor(number, last)):
            nodes.append(_Node(number, match[0], match.start()))
            last = number
    for index, node in enumerate(nodes):
        following = [other.start for other in nodes[index + 1 :] if len(other.number) <= len(node.number)]
        node.end = following[0] if following else len(text)

    printed_top = section_ref if "-" in section_ref else f"{section_ref[0]} {section_ref[1:]}"
    pieces: list[tuple[str, int, int]] = []

    def emit(ref: str, start: int, end: int) -> None:
        if not text[start:end].strip():
            return
        if pieces and len(text[start:end].strip()) < MIN_CHUNK:
            ref, start = pieces.pop()[:2]  # a bare heading or list item stays with what precedes it
        pieces.append((ref, start, end))

    def split(ref: str, number: tuple[int, ...], start: int, end: int) -> None:
        children = [n for n in nodes if len(n.number) == len(number) + 1 and n.number[: len(number)] == number]
        children = [n for n in children if start <= n.start < end]
        if not children or end - start <= CHUNK_LIMIT:
            emit(ref, start, end)
            return
        emit(ref, start, children[0].start)
        for child in children:
            split(child.printed.replace("A.", "A ").replace("  ", " "), child.number, child.start, child.end)

    split(printed_top, (), 0, len(text))
    return [Chunk(ref, text[start:end].strip()) for ref, start, end in pieces]


class CompoundSplitter:
    """Splits a compound into words the corpus itself uses.

    "Leitungswasserschäden" → Leitungswasser, Schäden, Leitung, Wasser. A part is
    known if the corpus uses it as a word at least twice, or if it is what remains
    of a compound once a common word is taken off its end or its start ("Bruch"
    from "Bruchschäden"). Every part but the last must be a noun; a linking
    "s" is allowed after the endings that take one. Wrong splits cost little: parts only feed the lowest search weight.
    """

    MIN_WORD = 8
    MIN_PART = 4
    MIN_USES = 2  # single occurrences are mostly PDF line-break debris
    ANCHOR_USES = 5  # how common a word must be before what it leaves behind counts as a part

    def __init__(self, corpus: list[str]) -> None:
        tokens = [token for text in corpus for token in WORD.findall(text)]
        self.frequency = Counter(token.lower() for token in tokens)
        usable = {word for word, uses in self.frequency.items() if uses >= self.MIN_USES and len(word) >= self.MIN_PART}
        self.nouns = {token.lower() for token in tokens if token[0].isupper()} & usable
        self.words = set(usable)
        anchors = {word for word in usable if self.frequency[word] >= self.ANCHOR_USES}
        for word in [w for w in self.frequency if len(w) >= self.MIN_WORD]:
            for cut in range(self.MIN_PART, len(word) - self.MIN_PART + 1):
                head, tail = word[:cut], word[cut:]
                if tail in anchors and head not in usable:
                    stem = self._without_link(head)
                    if len(stem) >= self.MIN_PART:
                        self.nouns.add(stem)
                        self.words.add(stem)
                if head in anchors and head in self.nouns and tail not in usable:
                    linked = tail.startswith("s") and self._takes_link(head)
                    rest = tail[1:] if linked else tail
                    if len(rest) >= self.MIN_PART and rest not in usable:
                        self.words.add(rest)

    @staticmethod
    def _takes_link(head: str) -> bool:
        return head.endswith(LINKING_S_AFTER)

    def _without_link(self, head: str) -> str:
        return head[:-1] if head.endswith("s") and self._takes_link(head[:-1]) else head

    def _best(self, word: str) -> list[str]:
        candidates: list[list[str]] = []

        def walk(position: int, parts: list[str]) -> None:
            if len(parts) >= 3:
                return
            tail = word[position:]
            if parts and tail in self.words:
                candidates.append([*parts, tail])
            for end in range(position + self.MIN_PART, len(word) - self.MIN_PART + 1):
                head = word[position:end]
                if head in self.nouns:
                    walk(end, [*parts, head])
                    if word[end] == "s" and self._takes_link(head):
                        walk(end + 1, [*parts, head])

        walk(0, [])
        if not candidates:
            return []
        # Fewest parts; among those, the split whose rarest part is most common.
        return min(candidates, key=lambda parts: (len(parts), -min(self.frequency[p] for p in parts), parts))

    def split(self, word: str) -> list[str]:
        """All parts, outermost first: a part that is itself a compound is split again."""
        word = word.lower()
        if len(word) < self.MIN_WORD:
            return []
        parts = self._best(word)
        return list(dict.fromkeys([*parts, *(inner for part in parts for inner in self.split(part))]))

    def parts_of(self, text: str) -> list[str]:
        """Distinct compound parts of all words in a text, in order of appearance."""
        seen: dict[str, None] = {}
        for token in WORD.findall(text):
            for part in self.split(token):
                seen.setdefault(part)
        return list(seen)
