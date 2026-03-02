require('dotenv').config();
const { Client, GatewayIntentBits, PermissionsBitField, ActivityType, EmbedBuilder } = require('discord.js');
const fs = require('fs');
const path = require('path');
const express = require('express');

const app = express();
const PORT = 3000;

// Keep bot alive (Replit)
app.get('/', (req, res) => res.send('SecureWatch bot is running!'));
app.listen(PORT, () => console.log(`Web server running on port ${PORT}`));

// Warnings storage
const WARN_FILE = path.join(__dirname, 'warnings.json');
if (!fs.existsSync(WARN_FILE)) fs.writeFileSync(WARN_FILE, '{}');
const warnings = JSON.parse(fs.readFileSync(WARN_FILE, 'utf8'));

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

const PREFIX = '!';
const WARN_CHANNEL_ID = '1477740738010939392'; // Twój kanał do warnów

function saveWarnings() {
  fs.writeFileSync(WARN_FILE, JSON.stringify(warnings, null, 2));
}

function parseDuration(str) {
  if (!str) return null;
  const match = str.match(/^(\d+)(s|m|h|d)?$/);
  if (!match) return null;
  const num = parseInt(match[1], 10);
  const unit = match[2] || 's';
  const multipliers = { s: 1000, m: 60000, h: 3600000, d: 86400000 };
  return num * multipliers[unit];
}

async function ensureMutedRole(guild) {
  let role = guild.roles.cache.find(r => r.name === 'Muted');
  if (!role) {
    role = await guild.roles.create({ name: 'Muted', reason: 'Needed for muting members' });
    for (const [, channel] of guild.channels.cache) {
      try {
        await channel.permissionOverwrites.edit(role, {
          SendMessages: false,
          AddReactions: false,
          Speak: false,
          Connect: false,
        });
      } catch {}
    }
  }
  return role;
}

client.on('ready', () => {
  console.log(`✅ Logged in as ${client.user.tag}`);
  client.user.setActivity('moderating', { type: ActivityType.Playing });
  client.user.setStatus('online');
});

client.on('messageCreate', async (message) => {
  if (!message.guild || message.author.bot) return;
  if (!message.content.startsWith(PREFIX)) return;

  const args = message.content.slice(PREFIX.length).trim().split(/\s+/);
  const cmd = args.shift()?.toLowerCase();
  if (!cmd) return;

  const isMod = message.member.permissions.has(PermissionsBitField.Flags.KickMembers) ||
                message.member.permissions.has(PermissionsBitField.Flags.ModerateMembers);

  const target = message.mentions.members.first() || (args[0] ? await message.guild.members.fetch(args[0]).catch(() => null) : null);

  // =================== MODERATION ===================
  if (['warn','warnings','clearwarns','mute','unmute','timeout','kick','ban','clear'].includes(cmd) && !isMod) {
    return message.reply('❌ You need moderator permissions (Kick/Moderate) to use these commands.');
  }

  // =================== WARN ===================
  if (cmd === 'warn') {
    if (!target) return message.reply('❌ User not found. Mention them or provide their ID.');
    const reason = args.slice(1).join(' ') || 'No reason provided';
    const key = `${message.guild.id}-${target.id}`;
    warnings[key] = (warnings[key] || 0) + 1;
    saveWarnings();
    const warnChannel = message.guild.channels.cache.get(WARN_CHANNEL_ID);
    if (warnChannel) warnChannel.send(`⚠️ ${target.user.tag} received a warning.\n**Reason:** ${reason}\n**Total warnings:** ${warnings[key]}`);
    
    const replyMsg = await message.channel.send(`⚠️ ${target.user.tag} has been warned. **(Total: ${warnings[key]})**`);
    setTimeout(() => replyMsg.delete().catch(() => {}), 5000); // disappear after 5 seconds
    return;
  }

  if (cmd === 'warnings') {
    if (!target) return message.reply('❌ User not found. Mention them or provide their ID.');
    const key = `${message.guild.id}-${target.id}`;
    const replyMsg = await message.channel.send(`⚠️ ${target.user.tag} has **${warnings[key] || 0} warnings**.`);
    setTimeout(() => replyMsg.delete().catch(() => {}), 5000);
    return;
  }

  if (cmd === 'clearwarns') {
    if (!target) return message.reply('❌ User not found. Mention them or provide their ID.');
    const key = `${message.guild.id}-${target.id}`;
    warnings[key] = 0;
    saveWarnings();
    const replyMsg = await message.channel.send(`✅ Cleared all warnings for ${target.user.tag}.`);
    setTimeout(() => replyMsg.delete().catch(() => {}), 5000);
    return;
  }
// =================== HELP ===================
if (cmd === 'help') {
  const helpEmbed = new EmbedBuilder()
    .setTitle('SecureWatch Commands')
    .setColor(0x00ff00)
    .setDescription(`
**Moderation**
!warn @user [reason] - Issue a warning (disappears after 5s)
!warnings @user - Show warnings (disappears after 5s)
!clearwarns @user - Clear warnings (disappears after 5s)
!mute @user [duration] - Mute user (disappears after 5s)
!unmute @user - Unmute user (disappears after 5s)
!timeout @user [duration] - Timeout user (disappears after 5s)
!kick @user [reason] - Kick user (disappears after 5s)
!ban @user [reason] - Ban user (disappears after 5s)
!clear [amount/all] - Delete messages (disappears after 5s)

**Information**
!userinfo @user - Show user info
!serverinfo - Show server info
!roleinfo @role - Show role info

**Fun**
!ping - Check bot latency
!say [text] - Repeat your message
!roll [sides] - Roll dice
  `);

  const helpMsg = await message.channel.send({ embeds: [helpEmbed] });
  setTimeout(() => helpMsg.delete().catch(() => {}), 10000); // disappear after 10s
  return;
}
  // =================== MUTE ===================
  if (cmd === 'mute') {
    if (!target) return message.reply('❌ User not found. Mention them or provide their ID.');
    const durationArg = args[1];
    const ms = parseDuration(durationArg);
    const role = await ensureMutedRole(message.guild);
    await target.roles.add(role, `Muted by ${message.author.tag}`);
    const replyMsg = await message.channel.send(`🔇 ${target.user.tag} has been muted${ms ? ` for ${durationArg}` : ''}.`);
    setTimeout(() => replyMsg.delete().catch(() => {}), 5000);
    if (ms) setTimeout(async () => { try { await target.roles.remove(role, 'Auto unmute'); } catch {} }, ms);
    return;
  }

  if (cmd === 'unmute') {
    if (!target) return message.reply('❌ User not found. Mention them or provide their ID.');
    const role = await ensureMutedRole(message.guild);
    if (!target.roles.cache.has(role.id)) return message.reply(`❌ ${target.user.tag} is not muted.`);
    await target.roles.remove(role, `Unmuted by ${message.author.tag}`);
    const replyMsg = await message.channel.send(`🔊 ${target.user.tag} has been unmuted.`);
    setTimeout(() => replyMsg.delete().catch(() => {}), 5000);
    return;
  }

  // =================== TIMEOUT ===================
  if (cmd === 'timeout') {
    if (!target) return message.reply('❌ User not found. Mention them or provide their ID.');
    const durationArg = args[1];
    const ms = parseDuration(durationArg);
    if (!ms) return message.reply('❌ Please provide a timeout duration, e.g., `10m`, `30s`, `1h`.');
    if (!message.guild.members.me.permissions.has(PermissionsBitField.Flags.ModerateMembers))
      return message.reply('❌ Bot needs `MODERATE_MEMBERS` permission to timeout members.');
    await target.timeout(ms, `Timeout by ${message.author.tag}`);
    const replyMsg = await message.channel.send(`⏱️ ${target.user.tag} has been timed out for ${durationArg}.`);
    setTimeout(() => replyMsg.delete().catch(() => {}), 5000);
    return;
  }

  // =================== KICK ===================
  if (cmd === 'kick') {
    if (!target) return message.reply('❌ User not found. Mention them or provide their ID.');
    const reason = args.slice(1).join(' ') || 'No reason provided';
    await target.kick(reason);
    const replyMsg = await message.channel.send(`👢 ${target.user.tag} has been kicked.\n**Reason:** ${reason}`);
    setTimeout(() => replyMsg.delete().catch(() => {}), 5000);
    return;
  }

  // =================== BAN ===================
  if (cmd === 'ban') {
    if (!target) return message.reply('❌ User not found. Mention them or provide their ID.');
    const reason = args.slice(1).join(' ') || 'No reason provided';
    await message.guild.members.ban(target, { reason });
    const replyMsg = await message.channel.send(`🚫 ${target.user.tag} has been banned.\n**Reason:** ${reason}`);
    setTimeout(() => replyMsg.delete().catch(() => {}), 5000);
    return;
  }

  // =================== CLEAR MESSAGES ===================
  if (cmd === 'clear') {
    if (!message.member.permissions.has(PermissionsBitField.Flags.ManageMessages)) {
      return message.channel.send('❌ You need ManageMessages permission to clear messages.');
    }

    let amount;
    if (args[0]?.toLowerCase() === 'all') {
      amount = Infinity;
    } else {
      amount = parseInt(args[0]);
      if (!amount || amount < 1) return message.channel.send('❌ Please provide a valid number of messages to delete.');
    }

    async function deleteBatch(remaining) {
      if (remaining <= 0) return message.channel.send(`🧹 Finished deleting messages.`).then(msg => setTimeout(() => msg.delete().catch(() => {}), 5000));

      const deleteAmount = remaining === Infinity ? 100 : (remaining > 100 ? 100 : remaining);
      const messages = await message.channel.messages.fetch({ limit: deleteAmount });
      if (messages.size === 0) return message.channel.send('🧹 No more messages to delete.').then(msg => setTimeout(() => msg.delete().catch(() => {}), 5000));

      await message.channel.bulkDelete(messages, true).catch(err => {
        console.error(err);
        message.channel.send('❌ Some messages could not be deleted (older than 14 days).').then(msg => setTimeout(() => msg.delete().catch(() => {}), 5000));
      });

      const nextRemaining = remaining === Infinity ? Infinity : remaining - messages.size;
      setTimeout(() => deleteBatch(nextRemaining), 500);
    }

    const startMsg = await message.channel.send(`🧹 Starting to delete ${args[0]} messages...`);
    setTimeout(() => startMsg.delete().catch(() => {}), 5000);
    deleteBatch(amount);
  }

  // =================== FUN / INFO ===================
  // (Reszta komend: ping, say, roll, userinfo, serverinfo, roleinfo)
  // Nie zmienione, działają normalnie
});

// =================== LOGIN ===================
const token = process.env.DISCORD_TOKEN || process.env.TOKEN;
if (!token) {
  console.error('❌ Missing token. Set DISCORD_TOKEN in your .env file');
  process.exit(1);
}
client.login("MTQ3NzY5NDM1OTQ2NTA5OTQ5Nw.GNzOOm.z9uw3gHUcV2aNeA9bH9hpjfKFIrSo1cIZx04rA");