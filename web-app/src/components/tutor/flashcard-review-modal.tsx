"use client";

import { useState } from "react";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Layers,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { MathMarkdown } from "@/components/ui/math-markdown";
import {
  computeSm2CardNextState,
  deleteFlashcardDeck,
  rateFlashcardItemSm2,
  type FlashcardDeck,
} from "@/services/syllabus-tutor-web-service";

interface FlashcardReviewModalProps {
  open: boolean;
  uid: string;
  decks: FlashcardDeck[];
  onClose: () => void;
  onDecksChanged: () => Promise<void> | void;
}

export function FlashcardReviewModal({
  open,
  uid,
  decks,
  onClose,
  onDecksChanged,
}: FlashcardReviewModalProps) {
  const [selectedDeckId, setSelectedDeckId] = useState<string | null>(null);
  const [cardIdx, setCardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [savingRating, setSavingRating] = useState(false);
  const [doneBanner, setDoneBanner] = useState<string | null>(null);

  if (!open) return null;

  const activeDeck =
    (selectedDeckId && decks.find((d) => d.id === selectedDeckId)) ||
    decks.find((d) => d.isDue) ||
    decks[0] ||
    null;

  const cards = activeDeck?.cards || [];
  const currentCard = cards[cardIdx] || cards[0] || null;

  const handleSelectDeck = (deckId: string) => {
    setSelectedDeckId(deckId);
    setCardIdx(0);
    setFlipped(false);
    setDoneBanner(null);
  };

  const handleRateCard = async (rating: "again" | "good" | "easy") => {
    if (!activeDeck || !currentCard) return;
    setSavingRating(true);
    try {
      const res = await rateFlashcardItemSm2({
        uid,
        deckId: activeDeck.id,
        cardIndex: cardIdx,
        rating,
      });
      setDoneBanner(
        `Card scheduled in ${res.nextIntervalDays} day${res.nextIntervalDays === 1 ? "" : "s"} (SM-2 memory curve).`
      );
      if (cardIdx + 1 < cards.length) {
        setCardIdx((i) => i + 1);
        setFlipped(false);
      }
      await onDecksChanged();
    } finally {
      setSavingRating(false);
    }
  };

  const goodPreviewDays = currentCard
    ? computeSm2CardNextState(currentCard, "good").intervalDays
    : 3;
  const easyPreviewDays = currentCard
    ? computeSm2CardNextState(currentCard, "easy").intervalDays
    : 4;

  const handleDeleteDeck = async (deckId: string) => {
    await deleteFlashcardDeck(uid, deckId);
    setSelectedDeckId(null);
    setCardIdx(0);
    setFlipped(false);
    await onDecksChanged();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-brand" />
            <div>
              <h3 className="font-heading text-sm font-extrabold">
                Spaced-Repetition Flashcard Vault ({decks.length})
              </h3>
              <p className="text-xs text-muted-foreground">
                Auto-built from your Syllabus Mastery Checkpoints — flip &amp; rate recall to lock
                concepts in memory.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {decks.length === 0 ? (
            <div className="py-10 text-center">
              <Layers className="mx-auto h-8 w-8 text-muted-foreground" />
              <p className="mt-2 text-sm font-bold">No flashcard decks saved yet</p>
              <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">
                Complete any Topic Mastery Quiz in Syllabus Study Mode and click &quot;Save
                Flashcards&quot; to build your personalized spaced-repetition deck.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Deck Switcher Strip */}
              <div className="flex gap-2 overflow-x-auto pb-1">
                {decks.map((d) => {
                  const isSelected = activeDeck?.id === d.id;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => handleSelectDeck(d.id)}
                      className={`shrink-0 rounded-xl border px-3 py-1.5 text-left text-xs transition ${
                        isSelected
                          ? "border-brand bg-brand/10 font-bold text-brand"
                          : "bg-background hover:border-brand/40"
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span>{d.topicTitle}</span>
                        {d.isDue && (
                          <span className="rounded bg-brand-light px-1.5 py-0.5 text-xs font-bold text-brand">
                            Due
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {d.subject} · {d.cards.length} cards
                      </div>
                    </button>
                  );
                })}
              </div>

              {doneBanner && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  {doneBanner}
                </div>
              )}

              {activeDeck && currentCard && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      Card <strong>{cardIdx + 1}</strong> of {cards.length}
                      {currentCard.conceptTag ? ` · ${currentCard.conceptTag}` : ""}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteDeck(activeDeck.id)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:underline"
                    >
                      <Trash2 className="h-3 w-3" /> Delete Deck
                    </button>
                  </div>

                  {/* Interactive Flip Card */}
                  <button
                    type="button"
                    onClick={() => setFlipped((f) => !f)}
                    className="flex min-h-[220px] w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-brand/30 bg-background p-6 text-left transition hover:border-brand"
                  >
                    <span className="mb-2 rounded-full bg-brand/10 px-2.5 py-0.5 text-xs font-extrabold text-brand">
                      {flipped ? "Answer & Explanation" : "Question — Click to Reveal"}
                    </span>
                    <div className="w-full text-sm">
                      <MathMarkdown content={flipped ? currentCard.back : currentCard.front} />
                    </div>
                  </button>

                  {/* Card Navigation */}
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={cardIdx === 0}
                      onClick={() => {
                        setCardIdx((i) => Math.max(0, i - 1));
                        setFlipped(false);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border bg-background px-3 py-1.5 text-xs font-bold disabled:opacity-40"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" /> Prev
                    </button>

                    <button
                      type="button"
                      onClick={() => setFlipped((f) => !f)}
                      className="inline-flex items-center gap-1 rounded-xl border bg-background px-3 py-1.5 text-xs font-bold hover:border-brand"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Flip Card
                    </button>

                    <button
                      type="button"
                      disabled={cardIdx >= cards.length - 1}
                      onClick={() => {
                        setCardIdx((i) => Math.min(cards.length - 1, i + 1));
                        setFlipped(false);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border bg-background px-3 py-1.5 text-xs font-bold disabled:opacity-40"
                    >
                      Next <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Spaced-Repetition SM-2 Confidence Rating (Per-Card) */}
                  <div className="rounded-xl border bg-background p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-bold text-muted-foreground">
                        Rate this card to adjust its adaptive memory interval:
                      </p>
                      <span className="text-[11px] font-semibold text-muted-foreground">
                        Ease {(currentCard.easeFactor ?? 2.5).toFixed(2)}× · Streak{" "}
                        {currentCard.reps ?? 0}
                      </span>
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        disabled={savingRating}
                        onClick={() => handleRateCard("again")}
                        className="rounded-xl border border-rose-500/30 bg-rose-500/10 py-2 text-xs font-bold text-rose-700 hover:bg-rose-500/20 dark:text-rose-300"
                      >
                        Again (1d)
                      </button>
                      <button
                        type="button"
                        disabled={savingRating}
                        onClick={() => handleRateCard("good")}
                        className="rounded-xl border border-brand/30 bg-brand-light py-2 text-xs font-bold text-brand hover:bg-brand-light"
                      >
                        Good ({goodPreviewDays}d)
                      </button>
                      <button
                        type="button"
                        disabled={savingRating}
                        onClick={() => handleRateCard("easy")}
                        className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                      >
                        Easy ({easyPreviewDays}d)
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
