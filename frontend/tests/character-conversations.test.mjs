import assert from "node:assert/strict";
import test from "node:test";
import {
  CONTACTS, availableActions, changePreference, converse, decodeBook, emptyBook,
  friendshipLabel, relationshipFor,
} from "../src/game/social/conversationModel.ts";

const [inez, dev, ren, sol] = CONTACTS;
const talk = (book, contact, actions, temperament = "direct") =>
  actions.reduce((current, action) => converse(current, contact, action, temperament).book, book);
const getToKnow = ["cars", "work", "story", "city", "auctionStory", "cars"];

test("conversations unlock romance through friendship and a reciprocated flirt", () => {
  const fresh = emptyBook();
  assert.deepEqual(availableActions(fresh, dev), ["cars", "city", "work", "story", "auctionStory", "challenge"]);
  assert.equal(converse(fresh, dev, "date", "playful").exchange, null);
  const familiar = talk(fresh, dev, ["cars", "work", "auctionStory", "city"]);
  const hesitant = converse(familiar, dev, "flirt", "reserved");
  assert.deepEqual(hesitant.exchange.thoughts, ["Taking it slow"]);
  assert.equal(availableActions(hesitant.book, dev).includes("date"), false);
  const interested = talk(familiar, dev, ["flirt"], "playful");
  assert.equal(availableActions(interested, dev).includes("date"), true);
});

test("rival lovers can break up and stay friends", () => {
  const rivals = talk(emptyBook(), ren, ["challenge", "cars", "challenge", "story", "work"]);
  const date = converse(talk(rivals, ren, ["flirt"]), ren, "date", "direct");
  assert.deepEqual(date.exchange.thoughts, ["Rival lovers"]);
  const ended = talk(date.book, ren, ["breakup"]);
  const history = relationshipFor(ended, ren.id);
  assert.equal(history.romance, "ex");
  assert.equal(history.reciprocated, false);
  assert.equal(history.rivalry, 36);
  assert.equal(friendshipLabel(history.rapport), "Friend");
  assert.equal(availableActions(ended, ren).includes("date"), false);
});

test("multiple partners require matching preferences and leaving exclusivity intact", () => {
  const exclusive = talk(emptyBook(), dev, [...getToKnow, "flirt", "date"]);
  const solReady = talk(exclusive, sol, [...getToKnow, "flirt"], "reserved");
  assert.equal(relationshipFor(talk(solReady, sol, ["date"]), sol.id).romance, "none");
  const open = talk(changePreference(solReady, "open"), sol, ["date"]);
  assert.equal(relationshipFor(open, sol.id).romance, "dating");
  assert.equal(changePreference(open, "exclusive"), open);
  const inezReady = talk(open, inez, [...getToKnow, "flirt"]);
  assert.equal(relationshipFor(talk(inezReady, inez, ["date"]), inez.id).romance, "none");
});

test("a story carries distinct ordered thoughts and a conversation book can be reopened", () => {
  const story = converse(emptyBook(), inez, "story", "reserved");
  const auction = converse(story.book, inez, "auctionStory", "reserved");
  assert.deepEqual(story.exchange.thoughts, ["Missed turn", "Coffee", "City lights"]);
  assert.deepEqual(auction.exchange.thoughts, ["Auction", "Brass key", "Locked booth"]);
  assert.equal(converse(auction.book, inez, "auctionStory", "reserved").book.contacts.inez.rapport, auction.book.contacts.inez.rapport);
  assert.deepEqual(decodeBook(JSON.stringify({ version: 1, ...auction.book })), auction.book);
  assert.equal(relationshipFor(emptyBook(), inez.id).rapport, 0);
});
