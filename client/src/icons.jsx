import React from 'react';
import Add from '@mui/icons-material/esm/AddRounded';
import Search from '@mui/icons-material/esm/SearchRounded';
import Close from '@mui/icons-material/esm/CloseRounded';
import Done from '@mui/icons-material/esm/DoneRounded';
import DoneAll from '@mui/icons-material/esm/DoneAllRounded';
import MoreHoriz from '@mui/icons-material/esm/MoreHorizRounded';
import DarkMode from '@mui/icons-material/esm/DarkModeRounded';
import LightMode from '@mui/icons-material/esm/LightModeRounded';
import Settings from '@mui/icons-material/esm/SettingsRounded';
import ArrowBack from '@mui/icons-material/esm/ArrowBackRounded';
import Send from '@mui/icons-material/esm/SendRounded';
import AttachFile from '@mui/icons-material/esm/AttachFileRounded';
import Mic from '@mui/icons-material/esm/MicRounded';
import SentimentSatisfiedAlt from '@mui/icons-material/esm/SentimentSatisfiedAltRounded';
import AutoAwesome from '@mui/icons-material/esm/AutoAwesomeRounded';
import Phone from '@mui/icons-material/esm/PhoneRounded';
import Videocam from '@mui/icons-material/esm/VideocamRounded';
import CallEnd from '@mui/icons-material/esm/CallEndRounded';
import PushPin from '@mui/icons-material/esm/PushPinRounded';
import Archive from '@mui/icons-material/esm/ArchiveRounded';
import Star from '@mui/icons-material/esm/StarRounded';
import StarBorder from '@mui/icons-material/esm/StarBorderRounded';
import NotificationsOff from '@mui/icons-material/esm/NotificationsOffRounded';
import Group from '@mui/icons-material/esm/GroupRounded';
import Download from '@mui/icons-material/esm/DownloadRounded';
import Edit from '@mui/icons-material/esm/EditRounded';
import Delete from '@mui/icons-material/esm/DeleteRounded';
import Reply from '@mui/icons-material/esm/ReplyRounded';
import Forward from '@mui/icons-material/esm/ForwardRounded';
import ContentCopy from '@mui/icons-material/esm/ContentCopyRounded';
import Logout from '@mui/icons-material/esm/LogoutRounded';
import Stop from '@mui/icons-material/esm/StopRounded';
import Menu from '@mui/icons-material/esm/MenuRounded';
import ChatBubbleOutline from '@mui/icons-material/esm/ChatBubbleOutlineRounded';
import PhotoCamera from '@mui/icons-material/esm/PhotoCameraRounded';
import Description from '@mui/icons-material/esm/DescriptionRounded';
import ExpandMore from '@mui/icons-material/esm/ExpandMoreRounded';
import Check from '@mui/icons-material/esm/CheckRounded';
import Circle from '@mui/icons-material/esm/CircleRounded';
import Person from '@mui/icons-material/esm/PersonRounded';
import KeyboardArrowDown from '@mui/icons-material/esm/KeyboardArrowDownRounded';
import ArrowForward from '@mui/icons-material/esm/ArrowForwardRounded';
import VolumeUp from '@mui/icons-material/esm/VolumeUpRounded';
import Lock from '@mui/icons-material/esm/LockRounded';
const icons = {
  Add,
  Search,
  Close,
  Done,
  DoneAll,
  MoreHoriz,
  DarkMode,
  LightMode,
  Settings,
  ArrowBack,
  Send,
  AttachFile,
  Mic,
  SentimentSatisfiedAlt,
  AutoAwesome,
  Phone,
  Videocam,
  CallEnd,
  PushPin,
  Archive,
  Star,
  StarBorder,
  NotificationsOff,
  Group,
  Download,
  Edit,
  Delete,
  Reply,
  Forward,
  ContentCopy,
  Logout,
  Stop,
  Menu,
  ChatBubbleOutline,
  PhotoCamera,
  Description,
  ExpandMore,
  Check,
  Circle,
  Person,
  KeyboardArrowDown,
  ArrowForward,
  VolumeUp,
  Lock,
};
export default function Icon({ name, size = 21 }) {
  const I = icons[name];
  return <I style={{ fontSize: size }} aria-hidden="true" />;
}
