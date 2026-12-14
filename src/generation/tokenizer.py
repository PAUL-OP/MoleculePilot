"""SMILES tokenizer preserving multi-character atoms and bracket expressions."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Iterable, Sequence

import torch

# Preserves bracketed atoms (e.g. [nH], [O-], [C@@H]), two-digit rings (%10), Br/Cl, bonds, branches
SMILES_REGEX = re.compile(
    r"(\[[^\]]+]|Br?|Cl?|N|O|S|P|F|I|b|c|n|o|s|p|\(|\)|\.|=|#|-|\+|\\\\|\/|:|~|@|\?|>|\*|\$|\%[0-9]{2}|[0-9])"
)


class SmilesTokenizer:
    """Bidirectional tokenizer mapping SMILES strings to integer token IDs."""

    PAD_TOKEN = "<PAD>"
    START_TOKEN = "<START>"
    END_TOKEN = "<END>"
    UNK_TOKEN = "<UNK>"

    SPECIAL_TOKENS = (PAD_TOKEN, START_TOKEN, END_TOKEN, UNK_TOKEN)

    def __init__(self, vocab: dict[str, int] | None = None) -> None:
        if vocab is None:
            self.token_to_id: dict[str, int] = {tok: idx for idx, tok in enumerate(self.SPECIAL_TOKENS)}
        else:
            self.token_to_id = dict(vocab)
        self.id_to_token: dict[int, str] = {idx: tok for tok, idx in self.token_to_id.items()}

    @property
    def pad_id(self) -> int:
        return self.token_to_id[self.PAD_TOKEN]

    @property
    def start_id(self) -> int:
        return self.token_to_id[self.START_TOKEN]

    @property
    def end_id(self) -> int:
        return self.token_to_id[self.END_TOKEN]

    @property
    def unk_id(self) -> int:
        return self.token_to_id[self.UNK_TOKEN]

    @property
    def vocab_size(self) -> int:
        return len(self.token_to_id)

    @staticmethod
    def tokenize(smiles: str) -> list[str]:
        """Split a SMILES string into chemical tokens."""
        if not smiles:
            return []
        tokens = SMILES_REGEX.findall(smiles.strip())
        return tokens

    @classmethod
    def build_vocab(cls, smiles_list: Iterable[str]) -> "SmilesTokenizer":
        """Build a deterministic vocabulary from a corpus of SMILES strings."""
        tokenizer = cls()
        unique_tokens: set[str] = set()
        for smi in smiles_list:
            unique_tokens.update(cls.tokenize(smi))

        for tok in sorted(unique_tokens):
            if tok not in tokenizer.token_to_id:
                idx = len(tokenizer.token_to_id)
                tokenizer.token_to_id[tok] = idx
                tokenizer.id_to_token[idx] = tok
        return tokenizer

    def encode(self, smiles: str, add_special_tokens: bool = True) -> list[int]:
        """Convert a SMILES string into token IDs."""
        tokens = self.tokenize(smiles)
        ids = [self.token_to_id.get(tok, self.unk_id) for tok in tokens]
        if add_special_tokens:
            return [self.start_id] + ids + [self.end_id]
        return ids

    def decode(self, token_ids: Sequence[int], strip_special_tokens: bool = True) -> str:
        """Convert token IDs back into a SMILES string, stopping at <END>."""
        out_tokens: list[str] = []
        special_set = set(self.SPECIAL_TOKENS)
        for tid in token_ids:
            idx = int(tid)
            tok = self.id_to_token.get(idx, self.UNK_TOKEN)
            if tok == self.END_TOKEN:
                break
            if strip_special_tokens and tok in special_set:
                continue
            out_tokens.append(tok)
        return "".join(out_tokens)

    def batch_encode(
        self,
        smiles_list: Sequence[str],
        add_special_tokens: bool = True,
        max_len: int | None = None,
    ) -> tuple[torch.Tensor, torch.Tensor]:
        """Encode and pad a batch of SMILES strings to `(padded_ids, lengths)`."""
        encoded = [self.encode(s, add_special_tokens=add_special_tokens) for s in smiles_list]
        if max_len is not None:
            encoded = [seq[:max_len] for seq in encoded]
        target_len = max((len(seq) for seq in encoded), default=0)
        padded = torch.full((len(encoded), target_len), self.pad_id, dtype=torch.long)
        lengths = torch.zeros(len(encoded), dtype=torch.long)
        for i, seq in enumerate(encoded):
            if seq:
                padded[i, : len(seq)] = torch.tensor(seq, dtype=torch.long)
            lengths[i] = len(seq)
        return padded, lengths

    def to_dict(self) -> dict[str, int]:
        return dict(self.token_to_id)

    @classmethod
    def from_dict(cls, data: dict[str, int]) -> "SmilesTokenizer":
        return cls(vocab=data)

    def save(self, path: str | Path) -> None:
        out_path = Path(path)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        with out_path.open("w", encoding="utf-8") as f:
            json.dump(self.to_dict(), f, indent=2)

    @classmethod
    def load(cls, path: str | Path) -> "SmilesTokenizer":
        with Path(path).open("r", encoding="utf-8") as f:
            data = json.load(f)
        return cls.from_dict(data)

    def get_syntax_spec(self) -> dict[str, object]:
        """Return token-ID mapping for syntax-constrained SMILES decoding."""
        ring_ids = {str(d): self.token_to_id[str(d)] for d in range(1, 10) if str(d) in self.token_to_id}
        bond_ids = [self.token_to_id[b] for b in ("=", "#", "/", "\\") if b in self.token_to_id]
        return {
            "open_paren_id": self.token_to_id.get("("),
            "close_paren_id": self.token_to_id.get(")"),
            "ring_ids": ring_ids,
            "bond_ids": bond_ids,
        }
