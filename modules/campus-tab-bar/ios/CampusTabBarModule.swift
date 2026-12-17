import ExpoModulesCore
import UIKit

struct CampusTabAvatar: Record {
  @Field var uri: String = ""
  @Field var identity: String = ""
}

public class CampusTabBarModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CampusTabBar")
    Function("isSupported") { true }
    View(CampusTabBarView.self) {
      Events("onSelectTab")
      Prop("selectedTab") { (view: CampusTabBarView, value: String) in view.select(value) }
      Prop("likeBadge") { (view: CampusTabBarView, value: Int) in view.badge(value, at: 1) }
      Prop("chatBadge") { (view: CampusTabBarView, value: Int) in view.badge(value, at: 2) }
      Prop("tintColor") { (view: CampusTabBarView, value: UIColor?) in view.setTint(value) }
      Prop("avatarSource") { (view: CampusTabBarView, value: CampusTabAvatar) in view.setAvatar(value) }
    }
  }
}
