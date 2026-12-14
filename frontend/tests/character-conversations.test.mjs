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

import { calendar, life, lifeKey } from "../src/game/social/harborLives.ts";

test("returning to a career catches up across missed shifts without rolling back jobs", () => {
  const now = Date.UTC(2026, 11, 3), day = 86400000;
  const a = lifeKey("one", "career"), b = lifeKey("two", "career");
  const shift = (d, key = a) => calendar(key, false, now + d * day);
  assert.equal(life("sol", shift(0)).role, "Grocery clerk");
  assert.match(life("sol", shift(1)).news, /robbery/);
  assert.equal(life("sol", shift(2)).role, "Job hunting");
  const next = life("sol", shift(3));
  assert.match(next.role, /dispatcher|Ferry clerk/);
  assert.equal(life("sol", shift(1)).role, next.role);
  assert.equal(life("sol", shift(400)).role, next.role);
  assert.equal(life("sol", shift(400, b)).role, "Grocery clerk");
  for (const id of ["sol","ren","inez","dev"]) {
    const time = shift(401);
    const stranger = life(id, time);
    const partner = life(id, time, "dating");
    assert.equal(partner.news, stranger.news);
    assert.ok(partner.reply.startsWith(stranger.reply) && partner.reply !== stranger.reply);
    assert.notEqual(life(id, time, "ex").reply, partner.reply);
  }
});

test("Inez waits for the actual delivery and remembers the first completion date", () => {
  const key = lifeKey("owner", "delivery");
  const day = 86400000, now = Date.UTC(2026, 11, 1);
  calendar(key, false, now);
  assert.match(life("inez", calendar(key, false, now + 90 * day)).news, /waiting/);
  assert.match(life("inez", calendar(key, true, now + 90 * day)).reply, /delivery you made/);
  assert.match(life("inez", calendar(key, true, now + 91 * day)).news, /lights/);
  assert.match(life("inez", calendar(key, false, now + 92 * day)).news, /apprentice/);
});
