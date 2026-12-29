import gc

import torch
from transformers import AutoModelForSequenceClassification, AutoTokenizer


class Classifier:
    def __init__(self, config, path):
        self.config, self.path = config, path

    def load(self):
        self.tokenizer = AutoTokenizer.from_pretrained(self.path, padding_side="left")
        self.model = AutoModelForSequenceClassification.from_pretrained(
            self.path, dtype=getattr(torch, self.config["dtype"])
        ).eval().to("cuda")

    @torch.inference_mode()
    def score_batch(self, pairs):
        texts = [self.config["input_format"].format(premise=p, hypothesis=h) for p, h in pairs]
        inputs = self.tokenizer(texts, padding=True, truncation=True, max_length=512, return_tensors="pt")
        logits = self.model(**inputs.to("cuda")).logits.float()
        return logits.softmax(-1)[:, self.config["entailment_index"]].tolist()

    def unload(self):
        self.model = self.tokenizer = None
        gc.collect()
        torch.cuda.empty_cache()
