import { Text, View } from "react-native";
import { IST_TIMEZONE } from "@athang/shared";

export default function CustomerHomeScreen() {
  return (
    <View>
      <Text>Athang Dairy Farm — {IST_TIMEZONE}</Text>
    </View>
  );
}
